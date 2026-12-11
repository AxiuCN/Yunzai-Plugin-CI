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

test("node:test 的 # SKIP 与 TAP skip 也计入跳过", () => {
  const results = createResults({ plugin: {}, env: {} })
  addUnit(results, {
    code: 0,
    stdout: [
      "﹣ 拒绝指向插件目录外的符号链接脚本 (1.2ms) # SKIP",
      "ok 3 - 无数据时跳过 # skip",
      "✔ 正常用例 (0.4ms)",
    ].join("\n"),
  })
  assert.equal(results.unit.skipped, 2)
  assert.match(results.unit.skipReasons[0], /符号链接/)
})

test("跳过原因同一行只计一次", () => {
  const results = createResults({ plugin: {}, env: {} })
  addUnit(results, { code: 0, stdout: "⏭ 缺数据", stderr: "⏭ 缺数据" })
  assert.equal(results.unit.skipped, 1)
})

test("单测没跑完（超时）记为失败并保留原因", () => {
  const results = createResults({ plugin: {}, env: {} })
  addUnit(results, {
    code: null,
    stdout: "部分输出",
    error: "pnpm test 未正常结束：命令超时：pnpm test",
  })
  assert.equal(results.unit.ran, true)
  assert.equal(results.unit.failed, 1)
  assert.match(results.unit.error, /命令超时/)
})
