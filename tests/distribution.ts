import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const root = resolve(import.meta.dirname, "..")
const pm = process.env.npm_execpath ?? "pnpm"
const temp = await mkdtemp(join(tmpdir(), "yinyang-distribution-"))
const consumer = join(temp, "site")
const upstream = join(temp, "theme")

function run(command: string, args: string[], cwd: string, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", windowsHide: true })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stdout + result.stderr)
  return result.stdout
}

function pnpm(args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
  if (/\.[cm]?js$/u.test(pm)) return run(process.execPath, [pm, ...args], cwd, env)
  // On Windows, pnpm's self-managed npm_execpath can point to a store hardlink that fails with ENOENT in nested hooks.
  if (process.platform === "win32") return run("cmd.exe", ["/d", "/s", "/c", "pnpm", ...args], cwd, env)
  return run(pm, args, cwd, env)
}

function build(base: string) {
  pnpm(["build"], consumer, { ...process.env, SITE_BASE: base, SITE_URL: "https://example.com" })
}

function commitTheme(message: string) {
  run("git", ["add", "--all"], upstream)
  run("git", ["-c", "user.name=YinYang Tests", "-c", "user.email=yinyang@example.com", "-c", "commit.gpgSign=false", "commit", "-m", message], upstream)
}

const output = (path: string) => readFile(join(consumer, "dist", path), "utf8")

try {
  await mkdir(upstream)
  for (const path of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "src"]) {
    await cp(join(root, path), join(upstream, path), { recursive: true })
  }
  const manifestPath = join(upstream, "package.json")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"))
  assert.equal(manifest.private, true)
  run("git", ["init", "--initial-branch=main"], upstream)
  commitTheme("Initial theme")

  await cp(join(root, "starter"), consumer, { recursive: true })
  const siteManifestPath = join(consumer, "package.json")
  const siteManifest = JSON.parse(await readFile(siteManifestPath, "utf8"))
  const selector = new URL(siteManifest.dependencies[manifest.name]).hash
  siteManifest.dependencies[manifest.name] = `git+${pathToFileURL(upstream).href}${selector}`
  await writeFile(siteManifestPath, JSON.stringify(siteManifest))
  pnpm(["install"], consumer)
  const installedManifest = join(consumer, "node_modules", manifest.name, "package.json")
  assert.equal(JSON.parse(await readFile(installedManifest, "utf8")).version, manifest.version)
  build("/")
  assert.match(await output("index.html"), /我的博客/u)
  assert.match(await output("index.html"), /href="\/logo\.png"/u)
  assert.match(await output("index.html"), /rel="apple-touch-icon"/u)
  const starterIco = await readFile(join(consumer, "dist/favicon.ico"))
  assert.deepEqual(starterIco.subarray(0, 6), Buffer.from([0, 0, 1, 0, 1, 0]))
  assert.match(await output("posts/hello/index.html"), /第一篇文章/u)
  assert.deepEqual((await readdir(join(consumer, "dist/posts"))).sort(), ["hello", "hello.md"])
  for (const path of ["tags/index.html", "notes/tags/index.html"]) {
    assert.match(await output(path), /暂无标签/u)
  }
  for (const path of ["tags.md", "notes/tags.md"]) {
    assert.match(await output(path), /暂无标签/u)
  }
  assert.match(await output("index.md"), /\/posts\/hello\.md\)/u)
  assert.match(await output("notes.md"), /暂无内容/u)

  await rm(join(consumer, "src/content/posts/hello/index.md"))
  build("/")
  assert.doesNotMatch(await output("index.xml"), /<item>/u)

  const config = await readFile(join(consumer, "astro.config.ts"), "utf8")
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>'
  const navigation = [
    { label: "Notebook", href: "/notes/", section: "/notes/", icon: "src/assets/icons/custom-notebook.svg" },
    { label: "Notebook feed", href: "/notes/index.xml", icon: "legacy-feed" },
    { label: "Source", href: "https://example.org/source", icon: "missing" }
  ]
  const navigationIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="currentColor"/></svg>'
  const legacyIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M3 3h14v14H3z" fill="currentColor"/></svg>'
  const noteBody =
    '---\ndate: 2026-01-01\ntags: [".", "🧪", "!!!", "阅读"]\n---\n\n' +
    ":::sidenote{#note2}\nA sidenote.\n:::\n\nA <!-- sidenote:note2 -->reference<!-- /sidenote:note2 -->.\n\n" +
    "![Site logo](/logo.png)\n\n~~~text\n" +
    "code line\n".repeat(16) +
    "~~~\n"
  const filesToKeep = {
    "astro.config.ts": config
      .replace("我的博客", "我的独立博客")
      .replace('author: "作者"', 'author: "作者", favicon: "favicon.svg"')
      .replace("ogImage: true", 'ogImage: true, verification: { "google-site-verification": "demo-token" }')
      .replace("originalMarkdown: true", 'originalMarkdown: { indexNotice: "> 完整站点索引：{llmsUrl}" }')
      .replace("postsPerPage: 30", "postsPerPage: 0")
      .replace(/navigation: \[[\s\S]*?\n      \],/u, "navigation: " + JSON.stringify(navigation) + ","),
    "src/assets/icons/custom-notebook.svg": navigationIcon,
    "assets/icons/legacy-feed.svg": legacyIcon,
    "public/favicon.svg": svg,
    "src/pages/about.astro":
      '---\nimport SiteLayout from "astro-theme-yinyang/layout"\n---\n\n<SiteLayout title="关于" schemaType="WebPage">\n  <meta slot="head" name="custom-page-meta" content="about-only" />\n  <section class="shell">\n    <h1 class="section-title">关于本站</h1>\n  </section>\n</SiteLayout>\n',
    "src/content/posts/nested/mine/index.md":
      '---\ntitle: "我的文章"\ndate: 2026-01-01\nupdated: 2026-02-01\ntags: [阅读]\ncover: /favicon.svg\ncoverAlt: "自定义封面说明"\n---\n\n## Sidenote examples\n\n## Sidenote a examples\n\n' +
      "$\\ce{H2O}$ [附件](attachment.txt) <!-- sidenote:a -->reference<!-- /sidenote:a -->\n\n:::sidenote{#a}\n## Examples\n\n[Local heading](#examples).\n:::\n",
    "src/content/posts/nested/mine/attachment.txt": "my attachment\n",
    "src/content/notes/2026-01/001.md":
      noteBody.replace("date: 2026-01-01", "date: 2026-01-01\nlang: en\ntitle: An English note") +
      '\n<svg xmlns:xlink="http://www.w3.org/1999/xlink" width="16" height="16"><defs><clipPath id="crop"><rect width="8" height="8"/></clipPath></defs><g clip-path="url(#crop)"><image xlink:href="./extra.svg" width="16" height="16"/></g></svg>\n',
    "src/content/notes/2026-01/002.md": noteBody,
    "src/content/notes/2025-10/001.md": "---\ndate: 2025-10-31T18:30:00Z\n---\n\nAfter midnight in Shanghai.\n",
    "src/content/notes/2026-01/extra.svg": svg
  }
  for (const [path, contents] of Object.entries(filesToKeep)) {
    const file = join(consumer, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, contents)
  }

  const nextDescription = "Updated theme on main"
  await writeFile(manifestPath, JSON.stringify({ ...manifest, description: nextDescription }))
  commitTheme("Update theme without changing package version")
  pnpm(["update", manifest.name], consumer)
  build("/my-blog")

  assert.equal(JSON.parse(await readFile(installedManifest, "utf8")).description, nextDescription)
  for (const [path, contents] of Object.entries(filesToKeep)) assert.deepEqual(await readFile(join(consumer, path)), Buffer.from(contents), path)
  const article = await output("posts/nested/mine/index.html")
  const homeHtml = await output("index.html")
  assert.match(homeHtml, /我的独立博客/u)
  assert.match(homeHtml, /<meta name="google-site-verification" content="demo-token">/u)
  assert.doesNotMatch(homeHtml, /name="custom-page-meta"/u)
  assert.match(article, /href="\/my-blog\/favicon\.svg"/u)
  assert.doesNotMatch(article, /rel="apple-touch-icon"/u)
  await assert.rejects(readFile(join(consumer, "dist/favicon.ico")), { code: "ENOENT" })
  assert.match(article, /property="og:image" content="https:\/\/example\.com\/my-blog\/favicon\.svg"/u)
  assert.match(article, /property="og:image:alt" content="自定义封面说明"/u)
  assert.match(article, /name="twitter:image:alt" content="自定义封面说明"/u)
  assert.match(article, /property="article:modified_time" content="2026-02-01T00:00:00\.000Z"/u)
  assert.match(article, /"dateModified":"2026-02-01T00:00:00\.000Z"/u)
  assert.doesNotMatch(article, /property="og:image:width"/u)
  assert.equal(await output("favicon.svg"), svg)
  const about = await output("about/index.html")
  assert.match(about, /关于本站/u)
  assert.match(about, /<meta name="custom-page-meta" content="about-only">/u)
  assert.match(about, /property="og:image" content="https:\/\/example\.com\/my-blog\/og\/site\.png\?v=[a-f0-9]{10}"/u)
  assert.match(about, /property="og:image:alt" content="[^"]+"/u)
  assert.doesNotMatch(about, /rel="alternate" type="text\/markdown/u)
  assert.match(about, /<link rel="alternate" type="text\/plain" title="我的独立博客 — llms\.txt" href="\/my-blog\/llms\.txt">/u)
  assert.match(await output("robots.txt"), /Sitemap: https:\/\/example\.com\/my-blog\/sitemap\.xml/u)
  assert.match(await output("llms.txt"), /\/my-blog\/posts\/nested\/mine\.md\)/u)
  assert.match(await output("llms.txt"), /\/my-blog\/tags\.md\)/u)
  assert.match(await output("index.md"), /https:\/\/example\.com\/my-blog\/posts\/nested\/mine\.md\)/u)
  assert.match(await output("tags.md"), /https:\/\/example\.com\/my-blog\/tags\/%E9%98%85%E8%AF%BB\.md\)/u)
  assert.match(await output("tags/阅读.md"), /https:\/\/example\.com\/my-blog\/posts\/nested\/mine\.md\)/u)
  assert.match(await output("notes.md"), /https:\/\/example\.com\/my-blog\/notes\/2025-11\.md\)/u)
  assert.match(await output("notes/2025-11.md"), /https:\/\/example\.com\/my-blog\/notes\/2025-10\/001\.md\)/u)
  const postMd = await output("posts/nested/mine.md")
  assert.match(postMd, /\[附件\]\(\.\/mine\/attachment\.txt\)/u)
  assert.match(postMd, /^cover: \/favicon\.svg$/mu)
  const subManifest = JSON.parse(await output("site.webmanifest")) as Record<string, unknown>
  assert.equal(subManifest.start_url, "/my-blog/")
  assert.match(await output("rss.xsl"), /<xsl:stylesheet/u)
  for (const ogFile of ["og/site.png", "og/notes/2026-01/001.png"]) {
    const png = await readFile(join(consumer, "dist", ogFile))
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ogFile)
    assert.equal(png.readUInt32BE(16), 1200, ogFile)
    assert.equal(png.readUInt32BE(20), 630, ogFile)
  }
  assert.match(article, /我的文章/u)
  assert.match(article, /class="katex"/u)
  const contents = [...article.matchAll(/<ol class="toc-links"[^>]*>([\s\S]*?)<\/ol>/gu)]
  assert.ok(contents.length > 0)
  const toc = contents[0]![1]
  assert.match(toc, /href="#sidenote-examples"/u)
  assert.equal(Array.from(toc.matchAll(/href="#sidenote-a-examples"/gu)).length, 1)
  assert.doesNotMatch(toc, /href="#sidenote-a-examples-1"/u)
  assert.equal(Array.from(article.matchAll(/id="sidenote-a-examples"/gu)).length, 1)
  assert.match(article, /<h2 id="sidenote-a-examples-1">/u)
  assert.match(article, /href="#sidenote-a-examples-1">Local heading/u)
  assert.match(article, /href="\/my-blog\/posts\/nested\/mine\/attachment\.txt"/u)
  assert.equal(await output("posts/nested/mine/attachment.txt"), "my attachment\n")
  const notes = await output("notes/index.html")
  assert.ok(notes.includes('href="/my-blog/notes/2025-11/"'))
  assert.ok(!notes.includes("After midnight in Shanghai."))
  const earlier = await output("notes/2025-11/index.html")
  assert.ok(earlier.includes('href="/my-blog/notes/2025-10/001/"'))
  assert.ok(earlier.includes('href="/my-blog/notes/2026-01/"'))
  assert.ok(earlier.includes("After midnight in Shanghai."))
  for (const id of ["001", "002"]) assert.ok(notes.includes('href="/my-blog/notes/2026-01/' + id + '/"'))
  const detail = await output("notes/2026-01/001/index.html")
  assert.match(detail, /<nav\b[^>]*aria-label="Primary navigation"[^>]*>[\s\S]*?Notebook[\s\S]*?<\/nav>/u)
  assert.ok(detail.includes(navigationIcon))
  assert.ok(detail.includes(legacyIcon))
  assert.match(detail, /href="https:\/\/example\.org\/source"[^>]*>\s*Source\s*<\/a>/u)
  assert.match(notes, /<html\b[^>]* lang="zh-CN"/u)
  assert.match(notes, /<span [^>]*lang="en">An English note<\/span>/u)
  assert.match(notes, /id="entry-notes_2F2026-01_2F001" class="reading" lang="en"/u)
  assert.doesNotMatch(notes, /id="entry-notes_2F2026-01_2F002" class="reading" lang=/u)
  assert.match(detail, /<h1 class="article-title" lang="en">/u)
  const notesFeed = await output("notes/index.xml")
  assert.match(notesFeed, /<language>zh-CN<\/language>/u)
  assert.equal([...notesFeed.matchAll(/<category>阅读<\/category>/gu)].length, 2)
  const noteMd = await output("notes/2026-01/001.md")
  assert.match(noteMd, /^author: '作者'$/mu)
  assert.match(noteMd, /^canonical: 'https:\/\/example\.com\/my-blog\/notes\/2026-01\/001\/'$/mu)
  assert.match(noteMd, /\n\n> 完整站点索引：https:\/\/example\.com\/my-blog\/llms\.txt\n\n/u)
  assert.ok(noteMd.includes(":::sidenote{#note2}"))
  assert.ok(noteMd.includes('xlink:href="./001/extra.svg"'))
  assert.doesNotMatch(await output("notes/2026-01/001/body.md"), /完整站点索引|canonical:/u)
  assert.match(detail, /xlink:href="\/my-blog\/notes\/2026-01\/001\/extra\.svg"/u)
  assert.match(detail, /clip-path="url\(#crop\)"/u)
  assert.match(notes, /<clipPath id="entry-notes_2F2026-01_2F001-crop"/u)
  assert.match(notes, /clip-path="url\(#entry-notes_2F2026-01_2F001-crop\)"/u)
  assert.equal(await output("notes/2026-01/001/extra.svg"), svg)

  const index = await output("notes/tags/index.html")
  const links = Array.from(index.matchAll(/href="\/my-blog\/(notes\/tags\/[^"/]+\/)"[^>]*>\s*#([^<]+?)\s*</gu), ([, url, label]) => [label, url] as const)
  const tags = new Map(links)
  assert.equal(tags.get("!!!"), "notes/tags/!!!/")
  assert.equal(tags.get("阅读"), "notes/tags/" + encodeURIComponent("阅读") + "/")
  assert.equal(new Set(tags.values()).size, 4)
  const readingTag = encodeURIComponent("阅读")
  assert.ok(notes.includes('href="/my-blog/notes/tags/' + readingTag + '/"'))
  assert.ok(detail.includes('href="/my-blog/notes/tags/' + readingTag + '/"'))
  const blogTag = await output("tags/阅读/index.html")
  assert.ok(blogTag.includes('href="/my-blog/posts/nested/mine/"'))
  assert.ok(!blogTag.includes('href="/my-blog/notes/2026-01/'))
  for (const label of [".", "🧪", "!!!", "阅读"]) {
    const url = tags.get(label)
    assert.ok(url, `Missing link for ${label}`)
    const tag = await output(decodeURIComponent(url) + "index.html")
    const tagMd = await output(decodeURIComponent(url).replace(/\/$/u, "") + ".md")
    for (const id of ["001", "002"]) {
      assert.ok(tag.includes('href="/my-blog/notes/2026-01/' + id + '/"'))
      assert.ok(tagMd.includes("https://example.com/my-blog/notes/2026-01/" + id + ".md)"))
    }
    assert.ok(!tag.includes('href="/my-blog/posts/nested/mine/"'))
    assert.ok(!tagMd.includes("/my-blog/posts/nested/mine/"))
    const redirect = await output(decodeURIComponent(url) + "page/1/index.html")
    assert.ok(redirect.includes("/my-blog/" + url), `Wrong redirect for ${label}`)
  }
  const inlineScripts = [...notes.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gu)].map((match) => match[1])
  for (const feature of ["sidenotes", "code-folds", "images"]) {
    assert.equal(inlineScripts.filter((script) => script.includes("[data-has-" + feature + "]")).length, 1, feature)
  }
  assert.match(await output("404.html"), /href="\/my-blog\/favicon\.svg"/u)
  const sitemapXml = await output("sitemap.xml")
  assert.match(sitemapXml, /<loc>https:\/\/example\.com\/my-blog\/posts\/nested\/mine\/<\/loc><lastmod>2026-02-01T00:00:00\.000Z<\/lastmod>/u)
  assert.match(sitemapXml, /<loc>https:\/\/example\.com\/my-blog\/<\/loc><lastmod>2026-02-01T00:00:00\.000Z<\/lastmod>/u)
  assert.deepEqual(await readdir(join(consumer, "dist/posts")), ["nested"])
  console.log("Theme installed and updated from main without tags. Root and subpath builds passed.")
} finally {
  assert.equal(dirname(temp), resolve(tmpdir()))
  await rm(temp, { recursive: true, force: true })
}
