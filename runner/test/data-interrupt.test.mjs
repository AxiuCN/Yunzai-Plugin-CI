import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { runCommand } from "../lib/process.mjs"

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test("signal 中断时杀掉子进程，并带回已产出的输出", { timeout: 60000 }, async () => {
  const controller = new AbortController()
  const code = "console.log('READY ' + process.pid); setInterval(() => {}, 1000)"
  const started = Date.now()
  const pending = runCommand(process.execPath, ["-e", code], { signal: controller.signal })
  await delay(500)
  controller.abort()
  const error = await pending.then(
    value => ({ unexpected: value }),
    failure => failure,
  )
  assert.equal(error.unexpected, undefined, "中断应导致拒绝而不是正常返回")
  assert.match(error.message, /命令被中断/)
  assert.equal(error.interrupted, true)
  assert.ok(Date.now() - started < 15000, `中断处理太慢：${Date.now() - started}ms`)
  const pid = Number(String(error.stdout).match(/READY (\d+)/)?.[1])
  assert.ok(pid > 0, "没拿到子进程 pid")
  await delay(500)
  assert.equal(alive(pid), false, "子进程没有被清理")
})

test("传入已中断的 signal 时立即拒绝并清理子进程", { timeout: 30000 }, async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    runCommand(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { signal: controller.signal }),
    /命令被中断/,
  )
})

test("data 模式显式 --profile 指向不存在的文件时按契约错误失败", { timeout: 60000 }, async () => {
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url))
  const fixture = fileURLToPath(new URL("../../fixtures/plugin-data", import.meta.url))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-data-profile-"))
  try {
    const result = await runCommand(
      process.execPath,
      [
        cli,
        "data",
        "--plugin-dir",
        fixture,
        "--script",
        "ci/build.mjs",
        "--profile",
        "ci/nope.mjs",
        "--work-dir",
        path.join(dir, "w"),
      ],
      { timeout: 60000 },
    )
    assert.equal(result.code, 3, `期望契约错误 3，实际 ${result.code}：${result.stderr || result.stdout}`)
    assert.match(result.stderr || result.stdout, /--profile 指向的文件不存在/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
