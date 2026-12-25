import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import { extname, join, relative } from "node:path"
import { test } from "node:test"
import { createMarkdownProcessor } from "@astrojs/markdown-remark"
import type { Element } from "hast"
import { fromHtml } from "hast-util-from-html"
import rehypeKatex from "rehype-katex"
import remarkMath from "remark-math"
import { visit } from "unist-util-visit"
import { formatEntryMarkdown } from "../src/core/markdown/entry-source.ts"
import { remarkLegacyMath } from "../src/core/markdown/legacy-math.ts"
import { sourcesFor } from "../src/features/notes/sources.server.ts"
import { remarkSidenotes } from "../src/features/reading/sidenotes/sidenotes.markdown.ts"
import { articleMarkup } from "../src/features/reading/shell/markup.server.ts"

const dist = process.env.TEST_DIST ?? "dist"
const file = (name: string) => readFile(dist + "/" + name, "utf8")
const article = "posts/reading/markdown/"
const articleMd = "posts/reading/markdown.md"
const base = process.env.SITE_BASE?.replace(/\/$/u, "") ?? ""

test("resolves embedded reading resources and keeps local references with their entry", () => {
  const { html } = articleMarkup(
    '<label for="field">Label</label><input id="field"><a name="legacy"></a><a href="#legacy">Anchor</a><a href="./#field">Field</a>' +
      '<img src="/logo.png" srcset="data:image/png;base64,A 1x, ./cover.png 2x, /blog/icon.png 3x"><a href="//example.org/docs">External</a>',
    new URL("https://example.com/blog/notes/2026-11/003/"),
    "note",
    "/blog/"
  )
  assert.match(html, /for="note-field"/u)
  assert.match(html, /id="note-field"/u)
  assert.match(html, /name="note-legacy"/u)
  assert.match(html, /href="#note-legacy"/u)
  assert.match(html, /href="#note-field"/u)
  assert.match(html, /src="\/blog\/logo\.png"/u)
  assert.match(html, /srcset="data:image\/png;base64,A 1x, \/blog\/notes\/2026-11\/003\/cover\.png 2x, \/blog\/icon\.png 3x"/u)
  assert.match(html, /href="\/\/example\.org\/docs"/u)
})

test("only headings outside the sidenote and footnote sections appear in the article directory", () => {
  const { headings, html } = articleMarkup(
    '<h2 id="sidenote-examples">Sidenote examples</h2><h2 id="cn-heading">中文排版与字体优化</h2><details data-sidenote="1"><summary>Note</summary><h2 id="sidenote-1-examples">Examples</h2></details>' +
      '<section data-footnotes><h2 id="footnote-label">Footnotes</h2></section>',
    new URL("https://example.com/posts/example/")
  )
  assert.deepEqual([...headings], ["sidenote-examples", "cn-heading"])
  assert.match(html, /id="cn-heading"[^>]*class="entry-title-phrases"[^>]*>.*<wbr>/u)
  assert.doesNotMatch(html, /id="sidenote-examples"[^>]*entry-title-phrases/u)
})

test("preserves authored text when line-start sidenotes share footnotes with the body", async () => {
  const processor = await createMarkdownProcessor({ remarkPlugins: [remarkSidenotes] })
  const original = "Keep \uE001 and &#xE001;.[^source]"
  const { code } = await processor.render(
    original +
      "\n<!-- sidenote:a -->Selected<!-- /sidenote:a -->.\n\n<!-- sidenote:b -->Again<!-- /sidenote:b -->.\n\n" +
      ":::sidenote{#a}\nA note with a definition.\n\n[^source]: Shared footnote.\n:::\n\n:::sidenote{#b}\nAnother note.\n:::"
  )
  assert.equal(code.match(/\uE001/gu)?.length, 2)
  assert.match(code, /data-sidenote-refs="a">Selected/u)
  assert.match(code, /data-sidenote-refs="b">Again/u)
  assert.match(code, /data-footnote-ref/u)
  assert.match(code, /Shared footnote/u)
})

test("cached and current Markdown tables render the same reading controls", () => {
  const table = "<table><thead><tr><th>Value</th></tr></thead><tbody><tr><td>One</td></tr></tbody></table>"
  const url = new URL("https://example.com/posts/example/")
  const fresh = articleMarkup(table, url)
  assert.match(fresh.html, /data-reading-action="copy"/u)
  assert.deepEqual(articleMarkup('<div class="table-scroll" data-table>' + table + "</div>", url), fresh)
})

test("renders nested content, original Markdown and the referenced source image", async () => {
  const home = await file("index.html")
  const html = await file(article + "index.html")
  const source = await file(articleMd)
  const body = await file(article + "body.md")
  assert.ok(home.includes('href="' + base + "/" + article + '"'))
  assert.match(html, /<strong><span data-sidenote-refs="1">阅读<\/span><\/strong>/u)
  assert.match(html, /data-sidenote-refs="1 2">记录/u)
  assert.match(html, /<details data-sidenote="1">/u)
  assert.match(html, /class="katex-display"/u)
  assert.match(html, /data-footnote-ref/u)
  assert.ok(html.includes(base + "/_astro/"))
  assert.ok(source.includes("<!-- sidenote:1 -->**阅读**"))
  assert.ok(source.includes(":::sidenote{#1}"))
  assert.ok(source.includes("./markdown/附件/阅读背景.png"))
  assert.ok(!source.includes("(./附件/阅读背景.png)"))
  assert.ok(source.startsWith("---"))
  assert.ok(body.startsWith("##"))
  assert.ok(body.includes("./附件/阅读背景.png"))
  assert.ok(!html.includes(body.slice(0, 100)))
  await assert.rejects(file(article + "index.md"), { code: "ENOENT" })
  const attachment = await readFile(dist + "/" + article + "附件/阅读背景.png")
  assert.equal(attachment.subarray(1, 4).toString(), "PNG")
})

test("preserves straight quotes and double hyphens in Chinese prose", async () => {
  const [post, note] = await Promise.all([file("posts/ai-engineering-probabilistic-model-feedback-system/index.html"), file("notes/2026-10/001/index.html")])
  assert.match(post, /类似"理解"的能力/u)
  assert.match(note, /原因--LLM/u)
})

test("only pages with the corresponding reading feature include its bootstrap", async () => {
  const homepage = await file("index.html")
  const fallback = await file("404.html")
  const code = await file("posts/syntax-highlighting-test/index.html")
  const sidenotes = await file("posts/sidenote-demo/index.html")
  const inlineScripts = (html: string) => [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gu)].map((match) => match[1]).join("\n")
  for (const html of [homepage, fallback]) assert.doesNotMatch(inlineScripts(html), /\[data-has-(sidenotes|code-folds)\]/u)
  assert.match(inlineScripts(code), /\[data-has-code-folds\]/u)
  assert.doesNotMatch(inlineScripts(code), /\[data-has-sidenotes\]/u)
  assert.match(inlineScripts(sidenotes), /\[data-has-sidenotes\]/u)
})

test("keeps Blog and Notes feeds separate and scopes repeated Notes IDs", async () => {
  const blog = await file("index.xml")
  const notes = await file("notes/index.xml")
  assert.ok(notes.split("<item>", 1)[0]?.includes(base + "/notes/</link>"))
  const timeline = await file("notes/index.html")
  assert.ok(timeline.includes('src="' + base + '/logo.png"'))
  const tree = fromHtml(timeline)
  const ids = new Set<string>()
  visit(tree, "element", ({ properties }) => {
    if (typeof properties.id !== "string") return
    assert.ok(!ids.has(properties.id), "duplicate ID " + properties.id)
    ids.add(properties.id)
  })
  assert.equal(Array.from(ids).filter((id) => id.endsWith("-摘录")).length, 2)
  assert.match(blog, /<guid[^>]*>https:\/\/[^<]+\/posts\/reading\/markdown\/<\/guid>/u)
  assert.match(notes, /<guid[^>]*>https:\/\/[^<]+\/notes\/2026-11\/001\/<\/guid>/u)
  assert.doesNotMatch(blog, /\/notes\/2026-11\//u)
  assert.doesNotMatch(notes, /\/posts\//u)
  assert.match(await file("404.html"), /返回首页/u)
})

test("sidenotes and body share a numbered footnote list in each published entry", async () => {
  for (const path of ["posts/sidenote-demo/", "notes/2026-11/003/", "notes/"]) {
    const html = await file(path + "index.html")
    if (path.startsWith("notes/")) {
      assert.match(html, /data-sidenote="图文"/u)
      assert.match(html, /data-sidenote-refs="图文"/u)
    }
    const page = fromHtml(html)
    let checked = false
    visit(page, "element", (reading) => {
      if (!Array.isArray(reading.properties.className) || !reading.properties.className.includes("reading")) return
      const references: Element[] = []
      const sidenoteReferences: Element[] = []
      const lists: Element[] = []
      let hasMath = false
      visit(reading, "element", (node) => {
        if (node.properties.dataFootnotes !== undefined) lists.push(node)
        if (node.properties.dataFootnoteRef !== undefined) references.push(node)
        if (node.tagName !== "details" || node.properties.dataSidenote === undefined) return
        visit(node, "element", (child) => {
          assert.equal(child.properties.dataFootnotes, undefined)
          if (child.tagName === "math") hasMath = true
          if (child.properties.dataFootnoteRef !== undefined) sidenoteReferences.push(child)
        })
      })
      if (!sidenoteReferences.length) return
      checked = true
      assert.ok(hasMath, "Expected rendered math in the sidenote")
      assert.equal(lists.length, 1)
      const list = lists[0]
      assert.ok(list)
      const hasParent = (reference: Element) => sidenoteReferences.includes(reference)
      const number = (reference: Element) => reference.children.map((node) => (node.type === "text" ? node.value : "")).join("")
      for (const side of sidenoteReferences) {
        const body = references.find((reference) => !hasParent(reference) && reference.properties.href === side.properties.href)
        assert.ok(body, "body and sidenote link to the same footnote")
        assert.equal(number(body), number(side))
        const id = decodeURIComponent(String(side.properties.href).slice(1))
        const backlinks = new Set<string>()
        visit(list, "element", (item) => {
          if (item.properties.id !== id) return
          visit(item, "element", ({ properties }) => {
            if (properties.dataFootnoteBackref !== undefined) backlinks.add(String(properties.href))
          })
        })
        assert.ok(backlinks.has("#" + body.properties.id) && backlinks.has("#" + side.properties.id))
      }
    })
    assert.ok(checked, "Expected a shared footnote on " + path)
  }
})

test("publishes a sitemap with content, taxonomy, and feed routes", async () => {
  const sitemap = await file("sitemap.xml")
  assert.match(sitemap, /<urlset[^>]+sitemaps\.org\/schemas\/sitemap\/0\.9/u)
  assert.match(sitemap, /\/posts\/math-demo\//u)
  assert.match(sitemap, /\/notes\//u)
  assert.match(sitemap, /\/tags\/math\//u)
  assert.match(sitemap, /<lastmod>[^<]+<\/lastmod>/u)
  assert.doesNotMatch(sitemap, /unpublished/u)
  assert.equal((sitemap.match(/<url>/gu) ?? []).length, new Set(sitemap.match(/<loc>([^<]+)/gu)).size)
})

function assertPngSize(buffer: Buffer, width: number, height: number, label: string) {
  assert.deepEqual(buffer.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), `${label} should be a PNG`)
  assert.equal(buffer.readUInt32BE(16), width, `${label} width`)
  assert.equal(buffer.readUInt32BE(20), height, `${label} height`)
}

test("publishes robots.txt, llms.txt, manifest, favicon.ico, and RSS XSL metadata", async () => {
  const robots = await file("robots.txt")
  assert.match(robots, /User-agent: \*/u)
  assert.match(robots, /Allow: \//u)
  assert.match(robots, /Disallow: .*\/\*\/body\.md/u)
  assert.match(robots, /Disallow: .*\/404-articles\.json/u)
  assert.match(robots, /Sitemap: https:\/\/[^/\s]+.*\/sitemap\.xml/u)

  const llms = await file("llms.txt")
  assert.match(llms, /^# /u)
  assert.match(llms, /\/posts\/math-demo\.md\)/u)
  assert.match(llms, /\/index\.md\)/u)
  assert.match(llms, /\/tags\.md\)/u)
  assert.match(llms, /\/notes\.md\)/u)
  assert.match(llms, /\/notes\/tags\.md\)/u)
  assert.match(llms, /\/index\.xml\)/u)
  assert.match(llms, /\/notes\/index\.xml\)/u)
  assert.doesNotMatch(llms, /unpublished/u)

  const manifest = JSON.parse(await file("site.webmanifest")) as Record<string, unknown>
  assert.equal(manifest.start_url, base + "/")
  assert.equal(manifest.theme_color, "#fcf8f0")
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0)

  const ico = await readFile(dist + "/favicon.ico")
  assert.deepEqual(ico.subarray(0, 6), Buffer.from([0, 0, 1, 0, 1, 0]))
  assert.equal(ico.subarray(22 + 1, 22 + 4).toString(), "PNG")

  const xsl = await file("rss.xsl")
  assert.match(xsl, /<xsl:stylesheet/u)
  for (const feedPath of ["index.xml", "notes/index.xml"]) {
    const xml = await file(feedPath)
    assert.match(xml, /<\?xml-stylesheet[^>]+rss\.xsl/u)
    assert.match(xml, /<atom:link[^>]+rel="self"/u)
    assert.doesNotMatch(xml, /<content:encoded>/u)
  }
})

test("generates 1200x630 PNG OG cards and complete SEO/JSON-LD metadata", async () => {
  assertPngSize(await readFile(dist + "/og/site.png"), 1200, 630, "og/site.png")
  assertPngSize(await readFile(dist + "/og/posts/math-demo.png"), 1200, 630, "og/posts/math-demo.png")
  assertPngSize(await readFile(dist + "/og/notes/2026-11/001.png"), 1200, 630, "og/notes/2026-11/001.png")

  const home = await file("index.html")
  assert.match(home, /property="og:site_name"/u)
  assert.match(home, /property="og:locale" content="zh_CN"/u)
  assert.match(home, /property="og:image" content="https:\/\/[^"]+\/og\/site\.png\?v=[a-f0-9]{10}"/u)
  assert.match(home, /property="og:image:alt" content="[^"]+"/u)
  assert.match(home, /name="twitter:card" content="summary_large_image"/u)
  assert.match(home, /name="twitter:image" content="https:\/\/[^"]+\/og\/site\.png\?v=[a-f0-9]{10}"/u)
  assert.match(home, /name="twitter:image:alt" content="[^"]+"/u)
  assert.match(home, /name="theme-color" content="#fcf8f0" media="\(prefers-color-scheme: light\)"/u)
  assert.match(home, /name="theme-color" content="#1b1a1d" media="\(prefers-color-scheme: dark\)"/u)
  assert.match(home, /rel="apple-touch-icon"/u)
  assert.match(home, /rel="manifest" href="[^"]*site\.webmanifest"/u)
  const homeLd = JSON.parse(home.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/u)?.[1] ?? "{}") as Record<string, unknown>
  assert.equal(homeLd["@type"], "Blog")

  const post = await file("posts/math-demo/index.html")
  assert.match(post, /property="og:image" content="https:\/\/[^"]+\/og\/posts\/math-demo\.png\?v=[a-f0-9]{10}"/u)
  assert.match(post, /property="og:image:alt" content="[^"]+"/u)
  assert.match(post, /property="og:image:width" content="1200"/u)
  assert.match(post, /property="article:published_time"/u)
  assert.match(post, /name="twitter:image:alt" content="[^"]+"/u)
  const postLd = JSON.parse(post.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/u)?.[1] ?? "{}") as Record<string, unknown>
  assert.equal(postLd["@type"], "BlogPosting")
  assert.ok(postLd.datePublished)
  assert.ok(postLd.mainEntityOfPage)
  assert.ok(postLd.inLanguage)

  const notFound = await file("404.html")
  assert.doesNotMatch(notFound, /application\/ld\+json/u)
  assert.doesNotMatch(notFound, /type="text\/markdown/u)
  assert.doesNotMatch(notFound, /llms\.txt/u)
})

test("enriches published entry Markdown with canonical metadata and site index notice without duplicating fields", () => {
  const raw = "---\ntitle: Demo\ndate: 2026-01-01\n---\n\nHello world.\n"
  const enriched = formatEntryMarkdown(raw, {
    canonical: "https://example.com/posts/demo/",
    author: "YinYang",
    llmsUrl: "https://example.com/llms.txt"
  })
  assert.match(
    enriched,
    /^---\ntitle: Demo\ndate: 2026-01-01\nauthor: 'YinYang'\ncanonical: 'https:\/\/example\.com\/posts\/demo\/'\n---\n\n> ## Site Index\n> Fetch the complete site index at: https:\/\/example\.com\/llms\.txt/u
  )
  assert.ok(enriched.endsWith("\n\nHello world.\n"))

  const preserved = formatEntryMarkdown("---\ntitle: Demo\nauthor: Custom\ncanonical: https://custom.example/demo/\n---\n\nBody.\n", {
    canonical: "https://example.com/posts/demo/",
    author: "YinYang"
  })
  assert.equal((preserved.match(/^author:/gmu) ?? []).length, 1)
  assert.equal((preserved.match(/^canonical:/gmu) ?? []).length, 1)
  assert.doesNotMatch(preserved, /Site Index/u)

  assert.equal(
    formatEntryMarkdown(raw, {
      canonical: "https://example.com/posts/demo/",
      author: "YinYang",
      frontmatter: false,
      indexNotice: false,
      llmsUrl: "https://example.com/llms.txt"
    }),
    raw
  )

  const noFrontmatterEnrichment = formatEntryMarkdown(raw, {
    canonical: "https://example.com/posts/demo/",
    author: "YinYang",
    frontmatter: false,
    indexNotice: true,
    llmsUrl: "https://example.com/llms.txt"
  })
  assert.doesNotMatch(noFrontmatterEnrichment, /^canonical:/mu)
  assert.match(noFrontmatterEnrichment, /> ## Site Index/u)

  const customNotice = formatEntryMarkdown(raw, {
    canonical: "https://example.com/posts/demo/",
    author: "YinYang",
    indexNotice: "> 自定义索引：{llmsUrl}",
    llmsUrl: "https://example.com/blog/llms.txt"
  })
  assert.match(customNotice, /^canonical: 'https:\/\/example\.com\/posts\/demo\/'$/mu)
  assert.match(customNotice, /\n\n> 自定义索引：https:\/\/example\.com\/blog\/llms\.txt\n\nHello world\.\n$/u)

  const withAssets =
    '---\ntitle: Demo\ndate: 2026-01-01\ncover: "./cover.png"\n---\n\n' +
    "![图](./pic.png) [![外链](cover.png)](../../notes/) [文档](<./my file.pdf>) [引用][ref]\n\n" +
    '<img src="./pic.png" srcset="./pic.png 1x, /logo.png 2x"> <svg><image xlink:href="icon.svg"/></svg>\n\n' +
    ":::sidenote{#a}\n![旁注图](./pic.png)\n:::\n\n" +
    '```md\n![代码里的](./pic.png)\n<img src="./pic.png">\n```\n\n`./pic.png`\n\n[ref]: ./pic.png "title"\n'
  const rewritten = formatEntryMarkdown(withAssets, {
    canonical: "https://example.com/posts/nested/demo/",
    frontmatter: false,
    indexNotice: false,
    assetPrefix: "./demo/",
    attachments: ["cover.png", "pic.png", "my file.pdf", "icon.svg"]
  })
  assert.match(rewritten, /^cover: "\.\/demo\/cover\.png"$/mu)
  assert.ok(rewritten.includes("![图](./demo/pic.png)"))
  assert.ok(rewritten.includes("[![外链](./demo/cover.png)](../../notes/)"))
  assert.ok(rewritten.includes("[文档](<./demo/my file.pdf>)"))
  assert.ok(rewritten.includes('src="./demo/pic.png" srcset="./demo/pic.png 1x, /logo.png 2x"'))
  assert.ok(rewritten.includes('xlink:href="./demo/icon.svg"'))
  assert.ok(rewritten.includes(":::sidenote{#a}\n![旁注图](./demo/pic.png)\n:::"))
  assert.ok(rewritten.includes('```md\n![代码里的](./pic.png)\n<img src="./pic.png">\n```'))
  assert.ok(rewritten.includes("`./pic.png`"))
  assert.ok(rewritten.includes('[ref]: ./demo/pic.png "title"'))
})

test("publishes path.md mirrors and alternate markdown links across directory routes", async () => {
  const homeMd = await file("index.md")
  assert.match(homeMd, /^# /u)
  assert.match(homeMd, /\/posts\/math-demo\.md\)/u)
  assert.match(homeMd, /\/tags\.md\)/u)
  assert.match(homeMd, /\/notes\.md\)/u)
  assert.match(homeMd, /\/notes\/tags\.md\)/u)

  const blogTagsMd = await file("tags.md")
  assert.match(blogTagsMd, /^# Blog 标签/u)
  assert.match(blogTagsMd, /\/tags\/math\.md\)/u)
  assert.match(blogTagsMd, /\/llms\.txt\)/u)

  const mathTagMd = await file("tags/math.md")
  assert.match(mathTagMd, /^# #math/u)
  assert.match(mathTagMd, /\/posts\/math-demo\.md\)/u)
  assert.match(mathTagMd, /\/tags\.md\)/u)
  assert.match(mathTagMd, /\/llms\.txt\)/u)

  const notesMd = await file("notes.md")
  assert.match(notesMd, /^# Notes/u)
  assert.match(notesMd, /## 月份归档/u)
  assert.match(notesMd, /\/notes\/2026-11\.md\)/u)
  assert.match(notesMd, /\/notes\/2026-10\.md\)/u)
  assert.match(notesMd, /\/notes\/2026-11\/001\.md\)/u)
  assert.match(notesMd, /\/llms\.txt\)/u)

  const monthMd = await file("notes/2026-10.md")
  assert.match(monthMd, /^# Notes · 2026-10/u)
  assert.match(monthMd, /\/notes\/2026-11\.md\)/u)
  assert.match(monthMd, /\/notes\/2026-08\.md\)/u)
  assert.match(monthMd, /\/notes\/2026-10\/001\.md\)/u)
  assert.match(monthMd, /\/llms\.txt\)/u)

  const notesTagsMd = await file("notes/tags.md")
  assert.match(notesTagsMd, /^# Notes 标签/u)
  const paginatedTagEncoded = encodeURIComponent("分页示例")
  assert.match(notesTagsMd, new RegExp(`/notes/tags/${paginatedTagEncoded}\\.md\\)`, "u"))
  assert.match(notesTagsMd, /\/llms\.txt\)/u)

  const page1Md = await file("notes/tags/分页示例.md")
  assert.match(page1Md, /^# #分页示例/u)
  assert.match(page1Md, new RegExp(`第 1 / 2 页 · \\[下一页\\]\\([^)]+/notes/tags/${paginatedTagEncoded}/page/2\\.md\\)`, "u"))
  assert.match(page1Md, /\/notes\/2026-07\/011\.md\)/u)
  assert.match(page1Md, /\/llms\.txt\)/u)

  const page2Md = await file("notes/tags/分页示例/page/2.md")
  assert.match(page2Md, /^# #分页示例（第 2 页）/u)
  assert.match(page2Md, new RegExp(`\\[上一页\\]\\([^)]+/notes/tags/${paginatedTagEncoded}\\.md\\) · 第 2 / 2 页`, "u"))
  assert.match(page2Md, /\/notes\/2026-07\/001\.md\)/u)
  assert.match(page2Md, /\/llms\.txt\)/u)
  await assert.rejects(file("notes/tags/分页示例/page/1.md"), { code: "ENOENT" })
  await assert.rejects(file("tags/index.md"), { code: "ENOENT" })
  await assert.rejects(file("notes/index.md"), { code: "ENOENT" })

  const alternateChecks: [string, string][] = [
    ["index.html", `${base}/index.md`],
    ["tags/index.html", `${base}/tags.md`],
    ["tags/math/index.html", `${base}/tags/math.md`],
    ["posts/math-demo/index.html", `${base}/posts/math-demo.md`],
    ["notes/index.html", `${base}/notes.md`],
    ["notes/2026-10/index.html", `${base}/notes/2026-10.md`],
    ["notes/2026-10/001/index.html", `${base}/notes/2026-10/001.md`],
    ["notes/tags/index.html", `${base}/notes/tags.md`],
    ["notes/tags/分页示例/index.html", `${base}/notes/tags/${paginatedTagEncoded}.md`],
    ["notes/tags/分页示例/page/2/index.html", `${base}/notes/tags/${paginatedTagEncoded}/page/2.md`]
  ]
  for (const [htmlPath, expectedHref] of alternateChecks) {
    const html = await file(htmlPath)
    assert.match(
      html,
      new RegExp(`<link rel="alternate" type="text/markdown; charset=utf-8" title="[^"]+ — Markdown" href="${expectedHref.replaceAll("/", "\\/")}">`, "u"),
      `Missing alternate markdown link in ${htmlPath}`
    )
    assert.match(
      html,
      new RegExp(`<link rel="alternate" type="text/plain" title="[^"]+ — llms\\.txt" href="${(base + "/llms.txt").replaceAll("/", "\\/")}">`, "u"),
      `Missing llms alternate link in ${htmlPath}`
    )
  }
})

test("renders Hugo display math and chemistry without swallowing later sections", async () => {
  const page = fromHtml(await file("posts/math-demo/index.html"))
  const headings = new Set<string>()
  const chemistry: string[] = []
  const errors: string[] = []
  let display = 0
  let tables = 0
  visit(page, "element", (element) => {
    if (element.tagName === "h2" && typeof element.properties.id === "string") headings.add(element.properties.id)
    if (element.tagName === "mtable") tables++
    const classes = element.properties.className
    if (Array.isArray(classes) && classes.includes("katex-display")) display++
    const text = element.children.map((node) => (node.type === "text" ? node.value : "")).join("")
    if (element.tagName === "annotation" && text.startsWith("\\ce{")) chemistry.push(text)
    if (element.tagName === "mstyle" && (element.properties.mathcolor ?? element.properties.mathColor) === "var(--math-error)") {
      visit(element, "text", (node) => {
        errors.push(node.value)
      })
    }
  })
  for (const id of ["矩阵", "分段函数", "多行对齐", "希腊字母与运算符", "化学式", "错误兜底"]) assert.ok(headings.has(id), "Missing section: " + id)
  assert.ok(display > 0, "Expected rendered display math")
  assert.ok(tables >= 3, "Expected rendered matrix, cases, and aligned rows")
  assert.ok(chemistry.length > 0, "Expected rendered chemistry")
  assert.ok(errors.length > 0, "Expected a visible math error fallback")
  assert.match(errors[0], /\\notacommand/u)
  const publishedMd = await file("posts/math-demo.md")
  const rawMd = await readFile("src/content/posts/math-demo/index.md", "utf8")
  const rawBody = rawMd.replace(/^---[\s\S]*?---\r?\n+/u, "")
  assert.match(publishedMd, /^author: '[^']+'/mu)
  assert.match(publishedMd, /^canonical: 'https:\/\/[^']+\/posts\/math-demo\/'/mu)
  assert.match(publishedMd, /> ## Site Index\n> Fetch the complete site index at: https:\/\/[^/\s]+.*\/llms\.txt/u)
  assert.ok(publishedMd.includes(rawBody))
  assert.doesNotMatch(await file("posts/math-demo/body.md"), /Site Index|canonical:/u)
})

test("ships WOFF2-only KaTeX fonts, subsetted code font, lean sidenote bootstrap, and no duplicated math source", async () => {
  const astroAssets = await readdir(dist + "/_astro")
  assert.deepEqual(
    astroAssets.filter((name) => /\.(?:woff|ttf)$/u.test(name)),
    []
  )
  const codeCss = await file("fonts/code.css")
  assert.match(codeCss, /url\([a-f0-9]+\.woff2\) format\("woff2"\)/u)
  assert.match(codeCss, /unicode-range:/u)
  assert.match(await file("posts/syntax-highlighting-test/index.html"), /data-code-font[^>]+fonts\/code\.css/u)
  assert.doesNotMatch(await file("posts/time-to-read/index.html"), /fonts\/code\.css/u)
  const mathHtml = await file("posts/math-demo/index.html")
  assert.doesNotMatch(mathHtml, /data-math-source=/u)
  assert.match(mathHtml, /<annotation encoding="application\/x-tex">/u)
  const sidenotesHtml = await file("posts/sidenote-demo/index.html")
  const sidenoteScripts = [...sidenotesHtml.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((match) => match[1]).filter((script) => script.includes("[data-has-sidenotes]"))
  assert.equal(sidenoteScripts.length, 1)
  assert.ok(Buffer.byteLength(sidenoteScripts[0]!) < 4096, `Expected lean sidenote bootstrap under 4KB, got ${Buffer.byteLength(sidenoteScripts[0]!)}B`)
})

test("excludes non-entry documents, drafts, and draft-only attachments", async () => {
  await assert.rejects(file("posts/reading/markdown/workspace/index.html"), { code: "ENOENT" })
  const forbiddenPaths = [
    "posts/unpublished/index.html",
    "posts/unpublished.md",
    "posts/unpublished/body.md",
    "posts/unpublished/draft-only.txt",
    "posts/unpublished/draft-only-image.png",
    "og/posts/unpublished.png",
    "tags/草稿独有文章标签/index.html",
    "tags/草稿独有文章标签.md",
    "notes/2026-12/index.html",
    "notes/2026-12.md",
    "notes/2026-12/001/index.html",
    "notes/2026-12/001.md",
    "notes/2026-12/001/body.md",
    "notes/2026-12/001/draft-note-only.txt",
    "notes/2026-12/001/draft-note-image.png",
    "og/notes/2026-12/001.png",
    "notes/tags/草稿独有短记标签/index.html",
    "notes/tags/草稿独有短记标签.md"
  ]
  for (const path of forbiddenPaths) {
    await assert.rejects(file(path), { code: "ENOENT" }, `Expected draft artifact not to exist: ${path}`)
  }

  const draftImages = await Promise.all([readFile("src/content/posts/unpublished/draft-only-image.png"), readFile("src/content/notes/2026-12/draft-note-image.png")])
  const pathLeakPattern = /unpublished|draft-only|draft-note|2026-12|草稿独有/iu
  const textLeakPattern = /unpublished|草稿示例|草稿独有文章标签|draft-post-secret-sentinel|draft-only|草稿短记示例|草稿独有短记标签|draft-note-secret-sentinel|draft-note|2026-12/iu
  const textExtensions = new Set([".html", ".xml", ".json", ".txt", ".md", ".css", ".js", ".webmanifest"])

  const entries = await readdir(dist, { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const fullPath = join(entry.parentPath, entry.name)
    const relPath = relative(dist, fullPath).replaceAll("\\", "/")
    let decodedPath = relPath
    try {
      decodedPath = decodeURIComponent(relPath)
    } catch {}
    assert.doesNotMatch(decodedPath, pathLeakPattern, `Draft path leaked into build output: ${relPath}`)
    const ext = extname(entry.name).toLowerCase()
    if (relPath.startsWith("_astro/") && ext === ".png") {
      const bytes = await readFile(fullPath)
      for (const draftImage of draftImages) {
        assert.ok(!bytes.equals(draftImage), `Draft image bytes leaked into build output: ${relPath}`)
      }
    }
    if (textExtensions.has(ext)) {
      const content = await readFile(fullPath, "utf8")
      assert.doesNotMatch(content, textLeakPattern, `Draft content leaked into ${relPath}`)
    }
  }
})

test("extracts author labels for multi-author platform URL sources and falls back cleanly", async () => {
  const cases: [string, string][] = [
    ["https://x.com/karpathy/status/1890000000000000000?s=20", "@karpathy"],
    ["https://x.com/OpenAI/article/1890000000000000000", "@OpenAI"],
    ["https://mobile.x.com/sama", "@sama"],
    ["https://twitter.com/dan_abramov/status/123456", "@dan_abramov"],
    ["https://fxtwitter.com/karpathy/status/123456", "@karpathy"],
    ["https://x.com/@karpathy/status/123456", "@karpathy"],
    ["https://x.com/i/web/status/123456", "x.com"],
    ["https://x.com/search?q=astro", "x.com"],
    ["https://x.com/home", "x.com"],
    ["https://x.com/", "x.com"],
    ["https://www.threads.net/@zuck/post/C123", "@zuck"],
    ["https://www.threads.com/@mosseri/post/C456", "@mosseri"],
    ["https://bsky.app/profile/danabra.mov/post/3l12345", "@danabra.mov"],
    ["https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur/post/3l12345", "bsky.app"],
    ["https://mastodon.social/@gargron/11223344", "@gargron"],
    ["https://hachyderm.io/@nova@mastodon.social/11223344", "@nova@mastodon.social"],
    ["https://www.youtube.com/@3blue1brown/videos", "@3blue1brown"],
    ["https://www.youtube.com/c/Computerphile", "@Computerphile"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "www.youtube.com"],
    ["https://medium.com/@dan_abramov/some-article-123", "@dan_abramov"],
    ["https://substack.com/@simonw/note/c-123", "@simonw"],
    ["https://open.substack.com/pub/stratechery/p/post-slug", "@stratechery"],
    ["https://www.tiktok.com/@creator/video/7123456", "@creator"],
    ["https://www.instagram.com/nasa/p/C123/", "@nasa"],
    ["https://www.instagram.com/stories/nasa/12345/", "@nasa"],
    ["https://www.instagram.com/stories/highlights/12345/", "www.instagram.com"],
    ["https://www.instagram.com/p/C123/", "www.instagram.com"],
    ["https://t.me/ruanyf/1234", "@ruanyf"],
    ["https://t.me/s/ruanyf/1234", "@ruanyf"],
    ["https://t.me/c/123456789/42", "t.me"],
    ["https://t.me/+AbCdEfGhIj", "t.me"],
    ["https://github.com/karpathy/nanoGPT", "@karpathy"],
    ["https://github.com/orgs/openai/discussions/1", "@openai"],
    ["https://github.com/sponsors/antfu", "@antfu"],
    ["https://github.com/trending", "github.com"],
    ["https://gist.github.com/karpathy/d4dee566867f8291f086", "@karpathy"],
    ["https://gitlab.com/inkscape/inkscape", "@inkscape"],
    ["https://codeberg.org/forgejo/forgejo", "@forgejo"],
    ["https://www.reddit.com/u/spez", "@spez"],
    ["https://old.reddit.com/user/spez/comments", "@spez"],
    ["https://www.reddit.com/r/LocalLLaMA/comments/abc/title/", "r/LocalLLaMA"],
    ["https://dev.to/author_1/my-post", "@author_1"],
    ["https://dev.to/t/javascript", "dev.to"],
    ["https://huggingface.co/openai/whisper-large-v3", "@openai"],
    ["https://huggingface.co/datasets/wikimedia/wikipedia", "@wikimedia"],
    ["https://huggingface.co/papers/2401.00001", "huggingface.co"],
    ["https://www.zhihu.com/people/kaifulee/posts", "@kaifulee"],
    ["https://www.zhihu.com/question/12345/answer/67890", "www.zhihu.com"],
    ["https://weibo.com/n/%E6%9D%8E%E5%BC%80%E5%A4%8D", "@李开复"],
    ["https://weibo.com/kaifulee", "@kaifulee"],
    ["https://weibo.com/1234567890/AbCdEf", "weibo.com"],
    ["https://weibo.com/u/1234567890", "weibo.com"],
    ["https://v2ex.com/member/livid", "@livid"],
    ["https://v2ex.com/t/1000000", "v2ex.com"],
    ["https://www.linkedin.com/in/satyanadella/", "@satyanadella"],
    ["https://www.twitch.tv/tsoding/videos", "@tsoding"],
    ["https://codepen.io/chriscoyier/pen/abc", "@chriscoyier"],
    ["https://www.npmjs.com/~sindresorhus", "@sindresorhus"],
    ["https://unpkg.com/@babel/core", "unpkg.com"],
    ["https://esm.sh/@preact/signals-core", "esm.sh"],
    ["https://www.douban.com/people/ahbei/", "@ahbei"],
    ["https://www.douban.com/people/1234567/", "www.douban.com"],
    ["https://www.cnblogs.com/author/p/12345.html", "@author"],
    ["https://blog.csdn.net/author_1/article/details/12345", "@author_1"],
    ["https://gohugo.io/documentation/", "gohugo.io"],
    ["https://mp.weixin.qq.com/s/VdjhAzjmdAkL-aHRGiEUHw", "mp.weixin.qq.com"]
  ]

  for (const [url, expected] of cases) {
    assert.deepEqual(sourcesFor(url), [{ label: expected, url }], `Expected ${url} -> ${expected}`)
  }

  assert.deepEqual(sourcesFor(["[自定义标题](https://x.com/karpathy/status/123)", "线下交流记录", "   "]), [
    { label: "自定义标题", url: "https://x.com/karpathy/status/123" },
    { label: "线下交流记录", url: undefined }
  ])

  const noteHtml = await file("notes/2026-08/006/index.html")
  assert.match(noteHtml, /href="https:\/\/x\.com\/astrodotbuild\/status\/1890000000000000000"[^>]*>\s*<span aria-hidden="true">↗<\/span>\s*<span>@astrodotbuild<\/span>/u)
  assert.match(noteHtml, /href="https:\/\/gohugo\.io\/documentation\/"[^>]*>\s*<span aria-hidden="true">↗<\/span>\s*<span>gohugo\.io<\/span>/u)
})

test("keeps text and later formulas after an unclosed legacy display", async () => {
  const processor = await createMarkdownProcessor({ remarkPlugins: [remarkMath, remarkLegacyMath], rehypePlugins: [rehypeKatex] })
  for (const tail of ["", "\n\n$$2+2$$"]) {
    const { code } = await processor.render("$$x = 1\n\n## Heading\n\nFollowing paragraph" + tail)
    assert.match(code, /<p>\$\$x = 1<\/p>/u)
    assert.match(code, /<h2\b[^>]*>Heading<\/h2>/u)
    assert.match(code, /<p>Following paragraph<\/p>/u)
    assert.equal((code.match(/class="katex-display"/gu) ?? []).length, tail ? 1 : 0)
  }
})
