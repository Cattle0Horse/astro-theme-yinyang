import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { parseStatusPorcelainZ, planVerification } from "./verify.mjs"

describe("verify planner", () => {
  test("routes documentation-only changes to fast Markdown/decisions checks without builds or browser tests", () => {
    const plan = planVerification([".agents/decisions/0001-static-output-build-time-first.md", "AGENTS.md"])
    const ids = plan.map((task) => task.id)
    assert.deepEqual(ids, ["decisions-check", "md-check"])
  })

  test("routes targeted browser specs for isolated feature edits", () => {
    const notFoundPlan = planVerification(["src/components/not-found/NotFound.tsx"])
    const browserTask = notFoundPlan.find((task) => task.id === "test:browser")
    assert.deepEqual(browserTask?.files, ["tests/browser/not-found.spec.ts"])
    assert.ok(notFoundPlan.some((task) => task.id === "boundaries-check"))
    assert.ok(notFoundPlan.some((task) => task.id === "test"))
    assert.ok(!notFoundPlan.some((task) => task.id === "test:distribution"))

    const readingPlan = planVerification(["src/lib/client/sidenotes-reader.ts"])
    assert.deepEqual(readingPlan.find((task) => task.id === "test:browser")?.files, ["tests/browser/reading.spec.ts"])
  })

  test("routes distribution test when starter or theme entrypoint changes", () => {
    const plan = planVerification(["starter/astro.config.ts"])
    assert.ok(plan.some((task) => task.id === "test:distribution"))
    assert.ok(!plan.some((task) => task.id === "test:browser"))
  })

  test("parses renamed porcelain -z entries including both old and new paths", () => {
    const parsed = parseStatusPorcelainZ("R  src/lib/server/markup.ts\0src/lib/markup.ts\0 M README.md\0")
    assert.deepEqual(parsed, ["src/lib/server/markup.ts", "src/lib/markup.ts", "README.md"])
  })
})
