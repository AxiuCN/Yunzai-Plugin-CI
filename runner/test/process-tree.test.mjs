import test from "node:test"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { killTree } from "../lib/process.mjs"

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test("主进程退出后仍能清掉孙进程", { timeout: 60000 }, async () => {
  const parentCode = [
    "const { spawn } = require('child_process')",
    "const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: process.platform === 'win32' })",
    "console.log(p.pid)",
    "setTimeout(() => process.exit(0), 300)",
  ].join(";")
  const parent = spawn(process.execPath, ["-e", parentCode], {
    stdio: ["ignore", "pipe", "inherit"],
    detached: process.platform !== "win32",
  })
  let childPid = 0
  parent.stdout.on("data", chunk => {
    childPid = Number(String(chunk).trim())
  })
  await new Promise(resolve => parent.once("exit", resolve))
  assert.ok(childPid > 0, "未拿到孙进程 PID")
  await new Promise(resolve => setTimeout(resolve, 200))
  assert.equal(alive(childPid), true, "孙进程应仍在运行")
  await killTree(parent)
  await new Promise(resolve => setTimeout(resolve, 1000))
  assert.equal(alive(childPid), false, "孙进程未被清理")
})
test("父进程已退出且没有残留时只记日志，不抛错", { skip: process.platform !== "win32" }, async () => {
  const messages = []
  await killTree({ pid: 999999, exitCode: 0, signalCode: null }, { log: message => messages.push(message) })
  assert.ok(messages.some(message => /未取到残留子进程快照/.test(message)))
})
