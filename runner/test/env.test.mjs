import test from "node:test"
import assert from "node:assert/strict"
import { normalizeSha256 } from "../lib/env.mjs"

const valid = "8431ac0ca7a64c11fa9862224f1960ef2f01496bd72e9dd720a15349fc76188b"

test("干净的 sha256 原样返回", () => {
  assert.equal(normalizeSha256(valid), valid)
})

test("去掉 Git Bash 的转义前缀与大小写差异", () => {
  assert.equal(normalizeSha256(`\\${valid.toUpperCase()}`), valid)
})

test("长度不对或缺失时记 null", () => {
  assert.equal(normalizeSha256(""), null)
  assert.equal(normalizeSha256(undefined), null)
  assert.equal(normalizeSha256("abc"), null)
})
