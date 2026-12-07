import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { resolveDataScript } from "../lib/data-script.mjs"

function makePlugin() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-data-script-"))
  fs.mkdirSync(path.join(dir, "ci"), { recursive: true })
  fs.writeFileSync(path.join(dir, "ci", "build.mjs"), "// fixture\n")
  return dir
}

test("接受插件内的相对脚本路径", () => {
  const dir = makePlugin()
  const script = resolveDataScript({ pluginDir: dir, script: "ci/build.mjs" })
  assert.equal(script.relative, "ci/build.mjs")
  assert.equal(script.absolute, path.join(dir, "ci", "build.mjs"))
})

test("拒绝 .. 越界", () => {
  const dir = makePlugin()
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script: "../escape.mjs" }),
    /不能包含 \.\./,
  )
})

test("拒绝绝对路径", () => {
  const dir = makePlugin()
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script: path.join(dir, "ci", "build.mjs") }),
    /必须是相对路径/,
  )
})

test("拒绝指向插件目录外的符号链接脚本", t => {
  const dir = makePlugin()
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ci-data-outside-"))
  const target = path.join(outside, "evil.mjs")
  fs.writeFileSync(target, "// outside\n")
  const link = path.join(dir, "ci", "link.mjs")
  try {
    fs.symlinkSync(target, link)
  } catch (error) {
    t.skip(`当前平台无法创建符号链接：${error.code}`)
    return
  }
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script: "ci/link.mjs" }),
    /符号链接越界/,
  )
})

test("拒绝不存在的脚本", () => {
  const dir = makePlugin()
  assert.throws(() => resolveDataScript({ pluginDir: dir, script: "ci/missing.mjs" }), /不存在/)
})
