import assert from "node:assert/strict"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"
import { cachedBinary, hasCachedBinary, pruneCacheNamespace } from "../src/core/publishing/build-cache.ts"
import { buildFonts } from "../src/core/publishing/build-fonts.ts"

async function withTempDir(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "yinyang-build-cache-"))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test("cachedBinary reuses persisted entries and pruneCacheNamespace drops stale files", async () => {
  await withTempDir(async (cacheDir) => {
    let calls = 0
    const compute = async () => {
      calls++
      return new Uint8Array([1, 2, 3, calls])
    }

    const first = await cachedBinary(cacheDir, "sample", "keep.bin", compute)
    const second = await cachedBinary(cacheDir, "sample", "keep.bin", compute)
    assert.equal(calls, 1)
    assert.deepEqual(second, first)
    assert.equal(await hasCachedBinary(cacheDir, "sample", "keep.bin"), true)

    await cachedBinary(cacheDir, "sample", "stale.bin", async () => new Uint8Array([9]))
    await pruneCacheNamespace(cacheDir, "sample", new Set(["keep.bin"]))

    assert.equal(await hasCachedBinary(cacheDir, "sample", "keep.bin"), true)
    assert.equal(await hasCachedBinary(cacheDir, "sample", "stale.bin"), false)
  })
})

test("buildFonts persists font shards under cacheDir and prunes stale shards", async () => {
  await withTempDir(async (root) => {
    const cacheDir = join(root, "cache")
    const siteA = join(root, "site-a")
    const siteB = join(root, "site-b")
    const html = '<!doctype html><html><head><link rel="stylesheet" href="/fonts/ui.css"></head><body><main class="reading">你好世界<code>const x = 1</code></main></body></html>'

    await Promise.all([mkdir(siteA, { recursive: true }), mkdir(siteB, { recursive: true })])
    await Promise.all([writeFile(join(siteA, "index.html"), html), writeFile(join(siteB, "index.html"), html)])

    await buildFonts({ dir: pathToFileURL(siteA), cacheDir })
    const cachedFilesFirst = (await readdir(join(cacheDir, "yinyang-fonts"))).sort()
    assert.ok(cachedFilesFirst.length > 0)

    await writeFile(join(cacheDir, "yinyang-fonts", "stale-shard.woff2"), "stale")
    await buildFonts({ dir: pathToFileURL(siteB), cacheDir })

    const cachedFilesSecond = (await readdir(join(cacheDir, "yinyang-fonts"))).sort()
    assert.deepEqual(cachedFilesSecond, cachedFilesFirst)
    assert.equal(await readFile(join(siteB, "fonts", "reading.css"), "utf8"), await readFile(join(siteA, "fonts", "reading.css"), "utf8"))
  })
})

test("buildFonts routes UI elements inside .reading to OPPO Sans, excludes aria-label, and subsets prose medium weight", async () => {
  await withTempDir(async (root) => {
    const cacheDir = join(root, "cache")
    const site = join(root, "site")
    const html =
      '<!doctype html><html><head><link rel="stylesheet" href="/fonts/ui.css"></head><body>' +
      '<button aria-label="仅读屏魑">按钮</button>' +
      '<article><h1 class="article-title">标题魍</h1><div class="reading">' +
      "<p>正文内容<strong>加粗魉</strong></p>" +
      "<figure><figcaption>图注魃</figcaption></figure>" +
      '<template data-image-retry><button class="loading-failed"><span>重试魈</span></button></template>' +
      "<code>const a = 1</code>" +
      "</div></article></body></html>"

    await mkdir(site, { recursive: true })
    await writeFile(join(site, "index.html"), html)
    await buildFonts({ dir: pathToFileURL(site), cacheDir })

    const [uiCss, readingCss, codeCss] = await Promise.all([
      readFile(join(site, "fonts", "ui.css"), "utf8"),
      readFile(join(site, "fonts", "reading.css"), "utf8"),
      readFile(join(site, "fonts", "code.css"), "utf8")
    ])

    const hex = (char: string) => char.codePointAt(0)!.toString(16)
    const hasGlyph = (css: string, char: string, weight?: string) => {
      const code = char.codePointAt(0)!
      for (const line of css.split("\n")) {
        if (weight && !line.includes(`font-weight:${weight};`)) continue
        const match = /unicode-range:([^}]+)/u.exec(line)
        if (!match) continue
        for (const range of match[1]!.split(",")) {
          const [start, end = start] = range
            .trim()
            .slice(2)
            .split("-")
            .map((part) => parseInt(part, 16))
          if (code >= start && code <= end) return true
        }
      }
      return false
    }

    assert.equal(hasGlyph(uiCss, "魃", "400"), true, `Expected figcaption glyph U+${hex("魃")} in ui.css 400`)
    assert.equal(hasGlyph(uiCss, "魈", "400"), true, `Expected template retry glyph U+${hex("魈")} in ui.css 400`)
    assert.equal(hasGlyph(uiCss, "魑"), false, `Expected aria-label-only glyph U+${hex("魑")} excluded from ui.css`)
    assert.equal(hasGlyph(readingCss, "魍", "500 700"), true, `Expected title glyph U+${hex("魍")} in reading.css medium`)
    assert.equal(hasGlyph(readingCss, "魉", "500 700"), true, `Expected strong glyph U+${hex("魉")} in reading.css medium`)
    assert.equal(hasGlyph(readingCss, "魃"), false, `Expected figcaption glyph U+${hex("魃")} excluded from reading.css`)
    assert.match(codeCss, /unicode-range:/u)
  })
})

test("production build populates asset, OG, and font caches under Astro cacheDir", async () => {
  const cacheRoot = join("node_modules", ".astro")
  const [assets, og, fonts] = await Promise.all([readdir(join(cacheRoot, "yinyang-assets")), readdir(join(cacheRoot, "yinyang-og")), readdir(join(cacheRoot, "yinyang-fonts"))])

  assert.ok(assets.some((name) => name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg")))
  assert.ok(og.length > 0 && og.every((name) => name.endsWith(".png")))
  assert.ok(fonts.length > 0 && fonts.every((name) => name.endsWith(".woff2")))
})
