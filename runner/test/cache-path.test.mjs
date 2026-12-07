import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { resolveDataCachePath } from "../lib/cache-path.mjs"

const workspace = path.resolve("/tmp/ci")

test("正常路径落在 plugin 内", () => {
  const target = resolveDataCachePath({
    workspace,
    pluginDir: ".",
    dataPath: "tool/engine/data",
  })
  assert.equal(target, path.resolve(workspace, "plugin/tool/engine/data"))
})

test("拒绝 ..", () => {
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: ".", dataPath: "../outside" }),
    /不能包含/,
  )
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: "../x", dataPath: "data" }),
    /不能包含/,
  )
})

test("拒绝绝对路径", () => {
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: ".", dataPath: "/etc/passwd" }),
    /相对路径/,
  )
})
