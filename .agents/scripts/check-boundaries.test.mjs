import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { checkBoundaries } from "./check-boundaries.mjs"

async function withTempRepo(files, callback) {
  const root = await mkdtemp(join(tmpdir(), "yinyang-boundaries-"))
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = join(root, rel)
      await mkdir(join(full, ".."), { recursive: true })
      await writeFile(full, content, "utf8")
    }
    await callback(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe("check-boundaries", () => {
  test("passes on valid unidirectional layered tree", async () => {
    await withTempRepo(
      {
        "package.json": JSON.stringify({ files: ["src/lib", "src/components", "src/layouts", "src/routes", "src/integration.ts"] }),
        "src/site.config.ts": "export const site = { title: 'Test' }\n",
        "src/lib/markdown/resources.ts": "export const ok = true\n",
        "src/lib/server/content.ts": 'import { ok } from "../markdown/resources"\nimport { site } from "../../site.config"\nexport const info = { ok, site }\n',
        "src/lib/client/runtime/protocol.ts": 'export const key = Symbol.for("yinyang.test")\nexport function fire() { document.dispatchEvent(new CustomEvent("yinyang:test")) }\n',
        "src/lib/client/runtime/scroll.ts": "export function scrollTop() { window.scrollTo(0, 0) }\n",
        "src/components/Header.astro":
          '---\nimport { info } from "../lib/server/content"\n---\n<div>{info.site.title}</div>\n<script>\nimport { scrollTop } from "../lib/client/runtime/scroll"\nscrollTop()\n</script>\n',
        "src/layouts/SiteLayout.astro": '---\nimport Header from "../components/Header.astro"\n---\n<Header />\n',
        "src/routes/index.astro": '---\nimport SiteLayout from "../layouts/SiteLayout.astro"\n---\n<SiteLayout />\n'
      },
      async (root) => {
        const result = await checkBoundaries(root)
        assert.equal(result.ok, true, result.errors.join("\n"))
      }
    )
  })

  test("blocks client->server, component->layout, node/react imports, cycles, stray lib/client files, raw CustomEvent/Symbol.for, inline naming, bare side-effect imports, banned names, and private package files", async () => {
    await withTempRepo(
      {
        "package.json": JSON.stringify({ files: ["src/lib", ".agents", "justfile"] }),
        "src/lib/stray.ts": "export const stray = 1\n",
        "src/lib/client/flat.ts": "export const flat = 1\n",
        "src/lib/server/a.ts": 'import { b } from "../client/reading/b"\nexport const a = b\n',
        "src/lib/client/reading/side.ts": "export function installSide() {}\n",
        "src/lib/client/reading/b.ts":
          'import { readFile } from "node:fs/promises"\nimport { useState } from "react"\nimport { a } from "../../server/a"\nimport "./side"\nconst k = Symbol.for("raw")\ndocument.dispatchEvent(new CustomEvent("raw"))\nexport const b = [readFile, useState, a, k]\n',
        "src/lib/client/reading/utils.ts": "export const u = 1\n",
        "src/components/Bad.astro":
          '---\nimport SiteLayout from "../layouts/SiteLayout.astro"\nimport boot from "../lib/client/reading/side.ts?inline-reading"\n---\n<SiteLayout>{boot}</SiteLayout>\n',
        "src/layouts/SiteLayout.astro": '---\nimport Bad from "../components/Bad.astro"\n---\n<Bad />\n'
      },
      async (root) => {
        const result = await checkBoundaries(root)
        assert.equal(result.ok, false)
        const joined = result.errors.join("\n")
        assert.match(joined, /files 白名单禁止包含开发\/私有路径/u)
        assert.match(joined, /src\/lib\/ 根目录禁止散落模块/u)
        assert.match(joined, /src\/lib\/client\/ 根目录禁止散落模块/u)
        assert.match(joined, /分层越界 lib-server -> lib-client/u)
        assert.match(joined, /分层越界 lib-client -> lib-server/u)
        assert.match(joined, /主题源码禁止引入 React 运行时或绑定依赖/u)
        assert.match(joined, /浏览器端模块禁止导入 Node 或构建专用依赖/u)
        assert.match(joined, /禁止直接构造 CustomEvent/u)
        assert.match(joined, /禁止直接使用 Symbol\.for/u)
        assert.match(joined, /\?inline-reading 内联脚本必须以 \.inline\.ts 结尾/u)
        assert.match(joined, /禁止无绑定本地副作用导入/u)
        assert.match(joined, /禁止使用空泛模块名 "utils"/u)
        assert.match(joined, /分层越界 components -> layouts/u)
        assert.match(joined, /循环依赖/u)
      }
    )
  })
})
