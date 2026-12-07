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

test("拒绝不存在的脚本", () => {
  const dir = makePlugin()
  assert.throws(() => resolveDataScript({ pluginDir: dir, script: "ci/missing.mjs" }), /不存在/)
})
