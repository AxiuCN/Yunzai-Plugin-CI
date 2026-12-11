import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { runCommand } from "../lib/process.mjs"

test("logFile 逐块落盘，capture=false 时不在内存里累积", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-run-log-"))
  const logFile = path.join(dir, "out.log")
  const result = await runCommand(
    process.execPath,
    ["-e", "process.stdout.write('a'.repeat(1000)); process.stderr.write('ERR')"],
    { logFile, capture: false, timeout: 30000 },
  )
  assert.equal(result.code, 0)
  assert.equal(result.stdout, "")
  assert.equal(result.stderr, "")
  const text = fs.readFileSync(logFile, "utf8")
  assert.equal(text.length, 1003)
  assert.ok(text.endsWith("ERR"))
})

test("高输出量 + 快速退出：输出一个字节都不丢", { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-run-big-"))
  const logFile = path.join(dir, "big.log")
  try {
    const chunk = "x".repeat(4096)
    const code = [
      `const chunk = ${JSON.stringify(chunk)}`,
      "for (let i = 0; i < 500; i++) process.stdout.write(chunk)",
      "process.stderr.write('TAIL-MARKER')",
    ].join("; ")
    const result = await runCommand(process.execPath, ["-e", code], { logFile, timeout: 30000 })
    assert.equal(result.code, 0)
    assert.equal(result.stdout.length, chunk.length * 500, "stdout 被截断")
    const text = fs.readFileSync(logFile, "utf8")
    assert.ok(text.includes("TAIL-MARKER"), "stderr 尾巴丢了")
    assert.equal(text.length, result.stdout.length + "TAIL-MARKER".length, "落盘字节数对不上")
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// 父进程退出后，继承了 stdout 的孙进程仍能往同一个管道里写（EOF 要等所有写端关闭）；
// 只按 exit 收尾就会把这一段丢掉。两个平台都能构造，所以不按平台跳过。
test(
  "退出之后才到达的输出也要收：按 close 而不是 exit 收尾",
  { timeout: 60000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-run-late-"))
    const logFile = path.join(dir, "late.log")
    try {
      const code = [
        'const { spawn } = require("child_process")',
        `const inner = 'setTimeout(() => process.stdout.write("LATE-DATA"), 300)'`,
        // 孙进程继承 stdout 并独立存活：父进程退出后它仍能往同一个管道里写
        'const g = spawn(process.execPath, ["-e", inner], { stdio: ["ignore", "inherit", "inherit"], detached: true })',
        "g.unref()",
        'process.stdout.write("EARLY-DATA")',
        // 先让 EARLY 刷进管道再退出：POSIX 上 write 之后立刻 exit 会把写入截断
        "setTimeout(() => process.exit(0), 100)",
      ].join("; ")
      const result = await runCommand(process.execPath, ["-e", code], { logFile, timeout: 30000 })
      // 先确认子进程本身跑通了：否则夹具写错会伪装成「输出丢失」
      assert.equal(result.code, 0, `子进程异常退出：${result.stderr}`)
      assert.ok(result.stdout.includes("EARLY-DATA"), "退出前的输出丢了")
      assert.ok(result.stdout.includes("LATE-DATA"), "退出后才到的输出被丢掉了")
      assert.ok(fs.readFileSync(logFile, "utf8").includes("LATE-DATA"), "日志文件缺退出后的输出")
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  },
)
