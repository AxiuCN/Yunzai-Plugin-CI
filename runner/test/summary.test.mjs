import test from "node:test"
import assert from "node:assert/strict"
import { renderSummary } from "../summary.mjs"

const results = {
  plugin: { name: "Demo-Plugin", commit: "abcdef1234567" },
  env: {
    platform: "linux",
    node: "v24.18.0",
    redis: { version: "8.0.0" },
    framework: { commit: "1234567890" },
    ci: { workflowSha: "fedcba9876543" },
    matrix: { platforms: "linux+windows" },
  },
  unit: { ran: true, passed: 1, failed: 0, skipped: 2, skipReasons: ["⏭ 缺数据"] },
  e2e: [
    { name: "通过", status: "passed" },
    { name: "失败", status: "failed", error: "断言不成立 | 管道符" },
    { name: "不支持", status: "unsupported", reason: "win32" },
  ],
  summary: { passed: 2, failed: 1, skipped: 2, unsupported: 1 },
}

test("概览包含结论与关键字段", () => {
  const md = renderSummary(results)
  assert.match(md, /\*\*结果：失败\*\*/)
  assert.match(md, /Demo-Plugin @ abcdef1/)
  assert.match(md, /e2e \| 通过 1 \/ 失败 1 \/ 跳过 0 \/ 不支持 1/)
})

test("失败与跳过原因分别列出，管道符被转义", () => {
  const md = renderSummary(results)
  assert.match(md, /### 失败的场景/)
  assert.match(md, /断言不成立 \\| 管道符/)
  assert.match(md, /### 跳过 \/ 不支持/)
  assert.match(md, /单测跳过/)
})

test("全部通过时不出现失败小节", () => {
  const md = renderSummary({
    ...results,
    unit: { ran: true, passed: 1, failed: 0, skipped: 0, skipReasons: [] },
    e2e: [{ name: "ok", status: "passed" }],
    summary: { passed: 2, failed: 0, skipped: 0, unsupported: 0 },
  })
  assert.match(md, /\*\*结果：通过\*\*/)
  assert.doesNotMatch(md, /### 失败的场景/)
})
