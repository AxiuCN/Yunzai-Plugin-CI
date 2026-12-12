import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { resolveDataScript } from "../lib/data-script.mjs"

function makePlugin(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-data-script-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "ci"), { recursive: true })
  fs.writeFileSync(path.join(dir, "ci", "build.mjs"), "// fixture\n")
  return dir
}

test("接受插件内的相对脚本路径", t => {
  const dir = makePlugin(t)
  const script = resolveDataScript({ pluginDir: dir, script: "ci/build.mjs" })
  assert.equal(script.relative, "ci/build.mjs")
  assert.equal(script.absolute, path.join(dir, "ci", "build.mjs"))
})

test("拒绝 .. 越界", t => {
  const dir = makePlugin(t)
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script: "../escape.mjs" }),
    /不能包含 \.\./,
  )
})

test("拒绝绝对路径", t => {
  const dir = makePlugin(t)
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script: path.join(dir, "ci", "build.mjs") }),
    /必须是相对路径/,
  )
})

test("拒绝指向插件目录外的符号链接脚本", t => {
  const dir = makePlugin(t)
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ci-data-outside-"))
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }))
  const target = path.join(outside, "evil.mjs")
  fs.writeFileSync(target, "// outside\n")
  let script = "ci/link.mjs"
  try {
    fs.symlinkSync(target, path.join(dir, script))
  } catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error
    // Windows 普通用户可用目录联接覆盖同一条真实路径检查。
    fs.symlinkSync(outside, path.join(dir, "ci", "linked"), "junction")
    script = "ci/linked/evil.mjs"
  }
  assert.throws(
    () => resolveDataScript({ pluginDir: dir, script }),
    /符号链接越界/,
  )
})

test("拒绝不存在的脚本", t => {
  const dir = makePlugin(t)
  assert.throws(() => resolveDataScript({ pluginDir: dir, script: "ci/missing.mjs" }), /不存在/)
})
