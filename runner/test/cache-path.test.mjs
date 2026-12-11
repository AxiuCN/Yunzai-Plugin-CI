import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { dataCachePathString, resolveDataCachePath } from "../lib/cache-path.mjs"
import { ContractError } from "../lib/errors.mjs"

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

test("规范化缓存路径字符串：去掉 . 段、统一 /", () => {
  assert.equal(
    dataCachePathString({ pluginDir: ".", dataPath: "tool/x/data" }),
    "plugin/tool/x/data",
  )
  assert.equal(
    dataCachePathString({ pluginDir: "./sub", dataPath: "./tool\\x\\data" }),
    "plugin/sub/tool/x/data",
  )
})

test("拒绝控制字符（含换行）", () => {
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: ".", dataPath: "data\nother" }),
    /控制字符/,
  )
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: "a\u0000b", dataPath: "data" }),
    /控制字符/,
  )
  assert.throws(
    () => dataCachePathString({ pluginDir: ".", dataPath: "a\u0007b" }),
    /控制字符/,
  )
})

test("拒绝绝对路径", () => {
  assert.throws(
    () => resolveDataCachePath({ workspace, pluginDir: ".", dataPath: "/etc/passwd" }),
    /相对路径/,
  )
})
test("插件目录里的符号链接不能把缓存路径带出 plugin/", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yci-cache-link-"))
  const plugin = path.join(root, "plugin", "demo")
  const outside = path.join(root, "outside")
  fs.mkdirSync(plugin, { recursive: true })
  fs.mkdirSync(path.join(outside, "data"), { recursive: true })
  try {
    fs.symlinkSync(outside, path.join(plugin, "cache"), "junction")
  } catch (error) {
    fs.rmSync(root, { recursive: true, force: true })
    return t.skip(`当前平台无法创建符号链接：${error.code}`)
  }
  try {
    assert.throws(
      () => resolveDataCachePath({ workspace: root, pluginDir: "demo", dataPath: "cache/data" }),
      (error) => error instanceof ContractError && /越界/.test(error.message),
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
