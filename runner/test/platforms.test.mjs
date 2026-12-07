import test from "node:test"
import assert from "node:assert/strict"
import { parsePlatforms, ALL_PLATFORMS } from "../lib/platforms.mjs"

test("默认两平台", () => {
  const result = parsePlatforms(undefined)
  assert.deepEqual(result.platforms, ["ubuntu-latest", "windows-latest"])
  assert.equal(result.reduced, false)
  assert.equal(result.label, "linux+windows")
})

test("显式缩减并保持固定顺序", () => {
  const result = parsePlatforms('["windows-latest","ubuntu-latest"]')
  assert.deepEqual(result.platforms, ["ubuntu-latest", "windows-latest"])
  assert.equal(result.reduced, false)
  const only = parsePlatforms('["windows-latest"]')
  assert.deepEqual(only.platforms, ["windows-latest"])
  assert.equal(only.reduced, true)
  assert.equal(only.label, "windows")
})

test("macOS 已移除，显式传入直接报错", () => {
  assert.throws(() => parsePlatforms('["macos-latest"]'), /macOS 已从 CI 移除/)
  assert.throws(() => parsePlatforms('["ubuntu-latest","macos-latest"]'), /macOS 已从 CI 移除/)
})

test("非法平台直接报错", () => {
  assert.throws(() => parsePlatforms('["ubuntu-22.04"]'), /不支持的平台/)
  assert.throws(() => parsePlatforms("not-json"), /JSON 数组/)
  assert.throws(() => parsePlatforms("[]"), /不能为空/)
})
