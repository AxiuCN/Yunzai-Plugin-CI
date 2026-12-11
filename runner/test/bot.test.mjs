import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { startBot } from "../lib/bot.mjs"
import { EnvironmentError } from "../lib/errors.mjs"

async function freePort() {
  const server = net.createServer()
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address()
  await new Promise(resolve => server.close(resolve))
  return port
}

// 进程一直活着但端口始终不监听：不能因为「没退出」就当成启动成功
test("框架存活但端口未监听时按启动失败处理", { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-bot-"))
  fs.writeFileSync(path.join(dir, "index.js"), "setInterval(() => {}, 1000)\n")
  const port = await freePort()
  try {
    await assert.rejects(
      startBot({
        frameworkDir: dir,
        port,
        logFile: path.join(dir, "bot.log"),
        bootTimeout: 1200,
      }),
      (error) => {
        assert.ok(error instanceof EnvironmentError, `应为环境错误，实际：${error?.name}`)
        assert.match(error.message, /始终未监听|未就绪|启动即退出/)
        return true
      },
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("框架启动即退出时按启动失败处理", { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-bot-"))
  fs.writeFileSync(path.join(dir, "index.js"), "process.exit(3)\n")
  const port = await freePort()
  try {
    await assert.rejects(
      startBot({
        frameworkDir: dir,
        port,
        logFile: path.join(dir, "bot.log"),
        bootTimeout: 5000,
      }),
      (error) => {
        assert.ok(error instanceof EnvironmentError)
        assert.match(error.message, /启动即退出（code=3）/)
        return true
      },
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
