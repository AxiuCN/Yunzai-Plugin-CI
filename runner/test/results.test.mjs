import test from "node:test"
import assert from "node:assert/strict"
import { createResults, addUnit, addScenario, finalizeResults } from "../lib/results.mjs"

test("汇总区分通过、失败、跳过、不支持", () => {
  const results = createResults({ plugin: { name: "p" }, env: {} })
  addUnit(results, { code: 0, stdout: "ok\n⏭ 跳过：缺数据" })
  addScenario(results, { name: "a", status: "passed" })
  addScenario(results, { name: "b", status: "unsupported", reason: "win32" })
  addScenario(results, { name: "c", status: "failed", error: "x" })
  finalizeResults(results)
  assert.equal(results.summary.passed, 2)
  assert.equal(results.summary.failed, 1)
  assert.equal(results.summary.skipped, 1)
  assert.equal(results.summary.unsupported, 1)
})
