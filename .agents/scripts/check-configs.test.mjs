import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { checkConfigs, checkJsonConfigAgainstSchema } from "./check-configs.mjs"

describe("check-configs", () => {
  test("rejects unknown and deprecated JSON config keys against schema", () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: {
        semi: { type: "boolean" },
        legacyOption: { type: "boolean", deprecated: true, deprecationMessage: "use modernOption" }
      }
    }
    const errors = checkJsonConfigAgainstSchema({ $schema: "./schema.json", semi: false, legacyOption: true, bogusKey: 1 }, schema, ".oxfmtrc.json")
    assert.equal(errors.length, 2)
    assert.ok(errors.some((error) => error.includes("legacyOption")))
    assert.ok(errors.some((error) => error.includes("bogusKey")))
  })

  test("rejects machine-local extends in .rumdl.toml", async () => {
    const root = await mkdtemp(join(tmpdir(), "yinyang-configs-"))
    try {
      await writeFile(
        join(root, ".rumdl.toml"),
        '#:schema https://raw.githubusercontent.com/rvben/rumdl/refs/heads/main/rumdl.schema.json\nextends = "~/.config/rumdl/rumdl.toml"\n',
        "utf8"
      )
      const result = await checkConfigs(root, [".rumdl.toml"])
      assert.equal(result.ok, false)
      assert.ok(result.errors.some((error) => error.includes("本机绝对路径或用户主目录")))
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
