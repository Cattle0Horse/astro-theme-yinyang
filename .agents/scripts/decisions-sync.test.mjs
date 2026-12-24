import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { parseFrontmatter, renderDecisionIndexBody, syncDecisions } from "./decisions-sync.mjs"

async function withTempDecisions(callback) {
  const root = await mkdtemp(join(tmpdir(), "yinyang-decisions-"))
  await mkdir(join(root, ".agents", "decisions"), { recursive: true })
  try {
    await callback(root, join(root, ".agents", "decisions"))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe("decisions-sync", () => {
  test("parses scalar and list frontmatter fields", () => {
    const parsed = parseFrontmatter(["---", "status: accepted", "scope: architecture", 'summary: "路径编码分层"', "supersedes:", "  - 0001-old.md", "---", "", "# Title"].join("\n"))
    assert.equal(parsed.error, undefined)
    assert.deepEqual(parsed.fields, {
      status: "accepted",
      scope: "architecture",
      summary: "路径编码分层",
      supersedes: ["0001-old.md"]
    })
  })

  test("generates sorted AGENTS.md index and validates idempotently", async () => {
    await withTempDecisions(async (root, dir) => {
      await writeFile(join(dir, "0001-old.md"), "---\nstatus: superseded\nscope: notes\nsummary: 旧方案\nsuperseded_by: 0002-new.md\n---\n\n# 0001\n", "utf8")
      await writeFile(join(dir, "0002-new.md"), "---\nstatus: accepted\nscope: notes\nsummary: 新方案\nsupersedes: 0001-old.md\n---\n\n# 0002\n", "utf8")
      await writeFile(join(dir, "0003-prop.md"), "---\nstatus: proposed\nscope: reading\nsummary: 提案方案\n---\n\n# 0003\n", "utf8")

      const first = await syncDecisions(root, { failOnChange: true })
      assert.equal(first.ok, false)
      assert.equal(first.changed, true)

      const content = await readFile(join(dir, "AGENTS.md"), "utf8")
      assert.match(content, /- \[notes\]\(0002-new\.md\): 新方案/u)
      assert.match(content, /- \[reading\]\(0003-prop\.md\): 提案方案/u)
      assert.match(content, /- \[notes\]\(0001-old\.md\) `superseded -> 0002-new\.md`: 旧方案/u)

      const checked = await syncDecisions(root, { check: true })
      assert.equal(checked.ok, true)
      assert.equal(checked.changed, false)
    })
  })

  test("rejects asymmetric supersedes/superseded_by references and bad filenames", async () => {
    await withTempDecisions(async (root, dir) => {
      await writeFile(join(dir, "bad_name.md"), "---\nstatus: accepted\nscope: x\nsummary: bad\n---\n", "utf8")
      await writeFile(join(dir, "0001-old.md"), "---\nstatus: superseded\nscope: notes\nsummary: 旧\nsuperseded_by: 0002-new.md\n---\n", "utf8")
      await writeFile(join(dir, "0002-new.md"), "---\nstatus: accepted\nscope: notes\nsummary: 新\n---\n", "utf8")

      const result = await syncDecisions(root, { check: true })
      assert.equal(result.ok, false)
      assert.ok(result.errors.some((line) => line.includes("bad_name.md")))
      assert.ok(result.errors.some((line) => line.includes("双向引用不一致")))
    })
  })

  test("renders empty accepted placeholder cleanly", () => {
    const body = renderDecisionIndexBody([])
    assert.match(body, /暂无现行决策/u)
  })
})
