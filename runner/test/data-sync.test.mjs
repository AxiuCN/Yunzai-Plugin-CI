import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { assertDataPath, syncDataBack } from "../lib/data-sync.mjs"
import { ContractError } from "../lib/errors.mjs"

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
// 危险形态是「祖先目录是链接」：`--data-path cache/data`，而 `cache` 指向插件目录外，
// rmSync/cpSync 会穿过链接操作到外面。只给最终目标做 realpath 不够（它可能还不存在）。
test("符号链接不能把回写带出插件目录", (t) => {
  const { root, installed, source } = makePair()
  fs.mkdirSync(path.join(installed, "cache", "data"), { recursive: true })
  fs.writeFileSync(path.join(installed, "cache", "data", "index.json"), "{}")
  const outside = path.join(root, "outside")
  fs.mkdirSync(path.join(outside, "data"), { recursive: true })
  fs.writeFileSync(path.join(outside, "data", "keep.txt"), "keep")
  try {
    fs.symlinkSync(outside, path.join(source, "cache"), "junction")
  } catch (error) {
    if (["EPERM", "EACCES", "ENOSYS", "EINVAL"].includes(error.code)) {
      return t.skip(`当前平台无法创建符号链接：${error.code}`)
    }
    throw error
  }
  assert.throws(
    () => syncDataBack({ installedPlugin: installed, sourceDir: source, dataPath: "cache/data" }),
    (error) => error instanceof ContractError && /越界/.test(error.message),
  )
  // 目录外的东西一个字节都不能动
  assert.equal(fs.readFileSync(path.join(outside, "data", "keep.txt"), "utf8"), "keep")
})
