import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { assertDataPath, syncDataBack } from "../lib/data-sync.mjs"

function makePair() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ci-data-sync-"))
  const installed = path.join(root, "framework", "plugins", "demo")
  const source = path.join(root, "checkout")
  fs.mkdirSync(path.join(installed, "data"), { recursive: true })
  fs.writeFileSync(path.join(installed, "data", "index.json"), '{"v":1}')
  fs.mkdirSync(source, { recursive: true })
  return { root, installed, source }
}

test("把安装副本的数据目录回写到插件源目录", () => {
  const { installed, source } = makePair()
  const result = syncDataBack({ installedPlugin: installed, sourceDir: source, dataPath: "data" })
  assert.equal(result.relative, "data")
  assert.equal(fs.readFileSync(path.join(source, "data", "index.json"), "utf8"), '{"v":1}')
})

test("回写前清掉源目录里的旧内容", () => {
  const { installed, source } = makePair()
  fs.mkdirSync(path.join(source, "data"), { recursive: true })
  fs.writeFileSync(path.join(source, "data", "stale.json"), "old")
  syncDataBack({ installedPlugin: installed, sourceDir: source, dataPath: "data" })
  assert.equal(fs.existsSync(path.join(source, "data", "stale.json")), false)
})

test("脚本没产出数据目录时报错", () => {
  const { installed, source } = makePair()
  assert.throws(
    () => syncDataBack({ installedPlugin: installed, sourceDir: source, dataPath: "missing" }),
    /没有产出/,
  )
})

test("--data-path 拒绝绝对路径与 ..", () => {
  assert.throws(() => assertDataPath("/abs/data"), /相对路径/)
  assert.throws(() => assertDataPath("../escape"), /不能包含 \.\./)
  assert.deepEqual(assertDataPath("./a/b"), ["a", "b"])
})
