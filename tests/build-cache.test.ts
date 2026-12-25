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

test("production build populates asset, OG, and font caches under Astro cacheDir", async () => {
  const cacheRoot = join("node_modules", ".astro")
  const [assets, og, fonts] = await Promise.all([readdir(join(cacheRoot, "yinyang-assets")), readdir(join(cacheRoot, "yinyang-og")), readdir(join(cacheRoot, "yinyang-fonts"))])

  assert.ok(assets.some((name) => name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg")))
  assert.ok(og.length > 0 && og.every((name) => name.endsWith(".png")))
  assert.ok(fonts.length > 0 && fonts.every((name) => name.endsWith(".woff2")))
})
