import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { checkJustfile } from "./check-justfile.mjs"

async function withJustfile(content, callback) {
  const root = await mkdtemp(join(tmpdir(), "yinyang-justfile-"))
  const path = join(root, "justfile")
  try {
    await writeFile(path, content, "utf8")
    await callback(path)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe("check-justfile", () => {
  test("accepts cleanly formatted justfile using [windows] set shell", async () => {
    await withJustfile('[windows]\nset shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]\n\nhello:\n    @echo ok\n', async (path) => {
      const result = checkJustfile(path)
      assert.equal(result.ok, true, result.errors.join("\n"))
    })
  })

  test("rejects deprecated windows-shell setting", async () => {
    await withJustfile('set windows-shell := ["powershell.exe", "-Command"]\n\nhello:\n    @echo ok\n', async (path) => {
      const result = checkJustfile(path)
      assert.equal(result.ok, false)
      assert.ok(result.errors.some((error) => error.includes("windows-shell")))
    })
  })

  test("rejects unformatted justfile", async () => {
    await withJustfile("hello:\n  @echo ok\n", async (path) => {
      const result = checkJustfile(path)
      assert.equal(result.ok, false)
      assert.ok(result.errors.some((error) => error.includes("justfile-fmt")))
    })
  })
})
