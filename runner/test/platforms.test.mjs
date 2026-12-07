import test from "node:test"
import assert from "node:assert/strict"
import { parsePlatforms, DEFAULT_PLATFORMS, ALLOWED_PLATFORMS } from "../lib/platforms.mjs"

test("默认两平台，不标 reduced/extended", () => {
  const result = parsePlatforms(undefined)
  assert.deepEqual(result.platforms, ["ubuntu-latest", "windows-latest"])
  assert.equal(result.reduced, false)
  assert.equal(result.extended, false)
  assert.equal(result.label, "linux+windows")
  assert.deepEqual(DEFAULT_PLATFORMS, ["ubuntu-latest", "windows-latest"])
})

test("显式加 macOS 是 extended，不是 reduced", () => {
  const result = parsePlatforms('["ubuntu-latest","windows-latest","macos-latest"]')
  assert.deepEqual(result.platforms, ["ubuntu-latest", "windows-latest", "macos-latest"])
  assert.equal(result.reduced, false)
  assert.equal(result.extended, true)
  assert.equal(result.label, "linux+windows+macos")
  assert.deepEqual(ALLOWED_PLATFORMS, ["ubuntu-latest", "windows-latest", "macos-latest"])
})

test("少跑平台算 reduced，即使多跑了 macOS", () => {
  const only = parsePlatforms('["windows-latest"]')
  assert.deepEqual(only.platforms, ["windows-latest"])
  assert.equal(only.reduced, true)
  assert.equal(only.extended, false)

  const mixed = parsePlatforms('["ubuntu-latest","macos-latest"]')
  assert.deepEqual(mixed.platforms, ["ubuntu-latest", "macos-latest"])
  assert.equal(mixed.reduced, true)
  assert.equal(mixed.extended, true)
})

test("非法平台直接报错", () => {
  assert.throws(() => parsePlatforms('["ubuntu-22.04"]'), /不支持的平台/)
  assert.throws(() => parsePlatforms("not-json"), /JSON 数组/)
  assert.throws(() => parsePlatforms("[]"), /不能为空/)
})
