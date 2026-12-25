import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { parseStatusPorcelainZ, planVerification, resolvePushBase } from "./verify.mjs"

describe("verify planner", () => {
  test("routes documentation-only changes to fast Markdown/decisions checks without builds or browser tests", () => {
    const plan = planVerification([".agents/decisions/0001-static-output-build-time-first.md", "AGENTS.md"])
    const ids = plan.map((task) => task.id)
    assert.deepEqual(ids, ["decisions-check", "md-check"])
  })

  test("routes targeted browser specs for isolated feature edits", () => {
    const notFoundPlan = planVerification(["src/features/not-found/not-found.ts"])
    const browserTask = notFoundPlan.find((task) => task.id === "test:browser")
    assert.deepEqual(browserTask?.files, ["tests/browser/not-found.spec.ts"])
    assert.ok(notFoundPlan.some((task) => task.id === "boundaries-check"))
    assert.ok(notFoundPlan.some((task) => task.id === "test"))
    assert.ok(!notFoundPlan.some((task) => task.id === "test:distribution"))

    const readingPlan = planVerification(["src/features/reading/sidenotes/reader.ts"])
    assert.deepEqual(readingPlan.find((task) => task.id === "test:browser")?.files, ["tests/browser/reading.spec.ts"])
  })

  test("routes distribution test when starter or theme entrypoint changes", () => {
    const plan = planVerification(["starter/astro.config.ts"])
    assert.ok(plan.some((task) => task.id === "test:distribution"))
    assert.ok(!plan.some((task) => task.id === "test:browser"))
  })

  test("parses renamed porcelain -z entries including both old and new paths", () => {
    const parsed = parseStatusPorcelainZ("R  src/features/reading/shell/markup.server.ts\0src/core/markup.ts\0 M README.md\0")
    assert.deepEqual(parsed, ["src/features/reading/shell/markup.server.ts", "src/core/markup.ts", "README.md"])
  })

  test("prefers non-zero push ref env vars before probing git upstream", () => {
    assert.equal(resolvePushBase(".", { PREK_FROM_REF: "abc1234" }), "abc1234")
    assert.equal(resolvePushBase(".", { PRE_COMMIT_FROM_REF: "def5678" }), "def5678")
    assert.notEqual(resolvePushBase(".", { PREK_FROM_REF: "0000000000000000000000000000000000000000" }), "0000000000000000000000000000000000000000")
  })
})
