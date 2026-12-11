import test from "node:test"
import assert from "node:assert/strict"
import { judgeDeadTest } from "../lib/dead-test.mjs"

const passed = { name: "a", status: "passed" }
const unsupported = { name: "b", status: "unsupported" }

test("零场景默认判死测试", () => {
  assert.match(judgeDeadTest({ scenarios: [] }).error, /未发现任何 e2e 场景/)
})

test("profile 显式 allowEmpty 才放行零场景", () => {
  assert.equal(judgeDeadTest({ scenarios: [], allowEmpty: true }), null)
})

test("全部 unsupported 默认判死测试", () => {
  assert.match(judgeDeadTest({ scenarios: [unsupported] }).error, /unsupported/)
})

test("显式 allowAllUnsupported 才算通过", () => {
  assert.equal(judgeDeadTest({ scenarios: [unsupported], allowAllUnsupported: true }), null)
})

test("有真跑过的场景就不算死测试", () => {
  assert.equal(judgeDeadTest({ scenarios: [unsupported, passed] }), null)
})
