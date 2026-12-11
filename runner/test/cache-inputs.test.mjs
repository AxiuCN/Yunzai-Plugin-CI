import test from "node:test"
import assert from "node:assert/strict"
import { validateCacheInputs } from "../lib/cache-inputs.mjs"
import { ContractError } from "../lib/errors.mjs"

test("两项都配置才算启用", () => {
  assert.equal(validateCacheInputs({ key: "k", path: "p" }).enabled, true)
})

test("两项都留空是正常关闭", () => {
  assert.equal(validateCacheInputs({ key: "", path: "" }).enabled, false)
})

test("只配一项按契约错误拒绝", () => {
  assert.throws(
    () => validateCacheInputs({ key: "k", path: "" }),
    (error) => error instanceof ContractError && /同时配置/.test(error.message),
  )
  assert.throws(
    () => validateCacheInputs({ key: "", path: "p" }),
    (error) => error instanceof ContractError && /同时配置/.test(error.message),
  )
})
