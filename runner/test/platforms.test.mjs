import test from "node:test"
import assert from "node:assert/strict"
import { parsePlatforms, ALL_PLATFORMS } from "../lib/platforms.mjs"

test("默认全平台", () => {
  const result = parsePlatforms(undefined)
  assert.deepEqual(result.platforms, ALL_PLATFORMS)
  assert.equal(result.reduced, false)
})

test("显式缩减并保持固定顺序", () => {
  const result = parsePlatforms('["macos-latest","ubuntu-latest"]')
  assert.deepEqual(result.platforms, ["ubuntu-latest", "macos-latest"])
  assert.equal(result.reduced, true)
  assert.equal(result.label, "linux+macos")
})

test("非法平台直接报错", () => {
  assert.throws(() => parsePlatforms('["ubuntu-22.04"]'), /不支持的平台/)
  assert.throws(() => parsePlatforms("not-json"), /JSON 数组/)
  assert.throws(() => parsePlatforms("[]"), /不能为空/)
})
