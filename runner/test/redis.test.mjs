import test from "node:test"
import assert from "node:assert/strict"
import net from "node:net"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { RespClient, startRedis } from "../lib/redis.mjs"
import { EnvironmentError } from "../lib/errors.mjs"

function fakeServer(reply) {
  return new Promise(resolve => {
    const server = net.createServer(socket => {
      socket.on("data", () => socket.write(reply))
    })
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }))
  })
}

test("Redis 的错误响应按 reject 处理，与真实客户端一致", async () => {
  const { server, port } = await fakeServer("-ERR unknown command 'NOPE'\r\n")
  const client = new RespClient({ port })
  try {
    await client.connect(2000)
    await assert.rejects(client.command("NOPE"), /unknown command/)
  } finally {
    await client.close()
    await new Promise(resolve => server.close(resolve))
  }
})

test("正常响应仍然 resolve", async () => {
  const { server, port } = await fakeServer("+PONG\r\n")
  const client = new RespClient({ port })
  try {
    await client.connect(2000)
    assert.equal(await client.command("PING"), "PONG")
  } finally {
    await client.close()
    await new Promise(resolve => server.close(resolve))
  }
})

test("Redis 可执行文件不存在时立即失败，不空等 30 秒", { timeout: 15000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-redis-"))
  const previous = process.env.CI_REDIS_BIN
  process.env.CI_REDIS_BIN = path.join(dir, "definitely-missing-redis")
  const started = Date.now()
  try {
    await assert.rejects(
      startRedis({ port: 63999, workDir: dir, logFile: path.join(dir, "redis.log") }),
      (error) => {
        assert.ok(error instanceof EnvironmentError)
        assert.match(error.message, /Redis 启动失败|启动后即退出/)
        return true
      },
    )
    assert.ok(Date.now() - started < 10000, `失败得太慢：${Date.now() - started}ms`)
  } finally {
    if (previous === undefined) delete process.env.CI_REDIS_BIN
    else process.env.CI_REDIS_BIN = previous
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
