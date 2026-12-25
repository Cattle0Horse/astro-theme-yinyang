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
  test("passes on valid Astro-native core + vertical features tree", async () => {
    await withTempRepo(
      {
        "package.json": JSON.stringify({ files: ["src/core", "src/features", "src/layouts", "src/routes", "src/integration.ts"] }),
        "src/site.config.ts": "export const site = { title: 'Test' }\n",
        "src/core/markdown/resources.ts": "export const ok = true\n",
        "src/core/publishing/content.ts": 'import { ok } from "../markdown/resources"\nimport { site } from "../../site.config"\nexport const info = { ok, site }\n',
        "src/core/runtime/protocol.ts": 'export const key = Symbol.for("yinyang.test")\nexport function fire() { document.dispatchEvent(new CustomEvent("yinyang:test")) }\n',
        "src/core/runtime/scroll.ts": "export function scrollTop() { window.scrollTo(0, 0) }\n",
        "src/features/header/navigation.server.ts": 'import { info } from "../../core/publishing/content"\nexport const title = info.site.title\n',
        "src/features/header/SiteHeader.astro":
          '---\nimport { title } from "./navigation.server"\n---\n<div>{title}</div>\n<script>\nimport { scrollTop } from "../../core/runtime/scroll"\nscrollTop()\n</script>\n',
        "src/layouts/SiteLayout.astro": '---\nimport SiteHeader from "../features/header/SiteHeader.astro"\n---\n<SiteHeader />\n',
        "src/routes/index.astro": '---\nimport SiteLayout from "../layouts/SiteLayout.astro"\n---\n<SiteLayout />\n'
      },
      async (root) => {
        const result = await checkBoundaries(root)
        assert.equal(result.ok, true, result.errors.join("\n"))
      }
    )
  })

  test("blocks cross-feature, core->feature, feature->layout, client->server, node/react imports, cycles, stray files, raw CustomEvent/Symbol.for, inline naming, bare side-effect imports, banned names, and private package files", async () => {
    await withTempRepo(
      {
        "package.json": JSON.stringify({ files: ["src/core", ".agents", "justfile"] }),
        "src/core/stray.ts": "export const stray = 1\n",
        "src/features/flat.ts": "export const flat = 1\n",
        "src/core/publishing/a.ts": 'import { b } from "../../features/reading/b"\nexport const a = b\n',
        "src/features/appearance/theme.ts": "export const theme = 'light'\n",
        "src/features/reading/side.ts": "export function installSide() {}\n",
        "src/features/reading/b.ts":
          'import { readFile } from "node:fs/promises"\nimport { useState } from "react"\nimport { a } from "../../core/publishing/a"\nimport { theme } from "../appearance/theme"\nimport "./side"\nconst k = Symbol.for("raw")\ndocument.dispatchEvent(new CustomEvent("raw"))\nexport const b = [readFile, useState, a, theme, k]\n',
        "src/features/reading/utils.ts": "export const u = 1\n",
        "src/features/header/Bad.astro":
          '---\nimport SiteLayout from "../../layouts/SiteLayout.astro"\nimport boot from "../reading/side.ts?inline-reading"\n---\n<SiteLayout>{boot}</SiteLayout>\n',
        "src/layouts/SiteLayout.astro": '---\nimport Bad from "../features/header/Bad.astro"\n---\n<Bad />\n'
      },
      async (root) => {
        const result = await checkBoundaries(root)
        assert.equal(result.ok, false)
        const joined = result.errors.join("\n")
        assert.match(joined, /files 白名单禁止包含开发\/私有路径/u)
        assert.match(joined, /src\/core\/ 根目录禁止散落模块/u)
        assert.match(joined, /src\/features\/ 根目录禁止散落模块/u)
        assert.match(joined, /分层越界 core-publishing -> feature/u)
        assert.match(joined, /禁止平级特性互相导入 features\/reading -> features\/appearance/u)
        assert.match(joined, /浏览器端脚本禁止导入构建期模块/u)
        assert.match(joined, /主题源码禁止引入 React 运行时或绑定依赖/u)
        assert.match(joined, /浏览器端模块禁止导入 Node 或构建专用依赖/u)
        assert.match(joined, /禁止直接构造 CustomEvent/u)
        assert.match(joined, /禁止直接使用 Symbol\.for/u)
        assert.match(joined, /\?inline-reading 内联脚本必须以 \.inline\.ts 结尾/u)
        assert.match(joined, /禁止无绑定本地副作用导入/u)
        assert.match(joined, /禁止使用空泛模块名 "utils"/u)
        assert.match(joined, /分层越界 feature -> layouts/u)
        assert.match(joined, /循环依赖/u)
      }
    )
  })
})
