import test from "node:test"
import assert from "node:assert/strict"
import net from "node:net"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { assertPortFree, isPortListening, runCommand } from "../lib/process.mjs"
import { EnvironmentError } from "../lib/errors.mjs"

function listen() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }))
  })
}

function close(server) {
  return new Promise(resolve => server.close(() => resolve()))
}

test("端口被占用时预检失败，退出码按环境错误", async () => {
  const { server, port } = await listen()
  try {
    let hits = 0
    server.on("connection", socket => {
      hits++
      socket.destroy()
    })
    await assert.rejects(
      assertPortFree({ port, label: "Redis", flag: "redis-port" }),
      (error) => {
        assert.ok(error instanceof EnvironmentError)
        assert.match(error.message, /Redis 端口已被占用/)
        assert.match(error.message, /--redis-port/)
        assert.equal(error.exitCode, 2)
        return true
      },
    )
    assert.equal(hits, 0)
    assert.ok(server.listening)
  } finally {
    await close(server)
  }
})

test("端口重复或不合法时 CLI 在创建工作目录之前拒绝运行", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yci-ports-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const workDir = path.join(root, "work")
  for (const args of [
    ["--port", "23456", "--redis-port", "23456"],
    ["--port", "0"],
    ["--redis-port", "65536"],
    ["--port", "1.5"],
    ["--redis-port"],
  ]) {
    const result = await runCommand(process.execPath, [
      "runner/cli.mjs", "run", "--plugin-dir", "fixtures/plugin-smoke", "--work-dir", workDir, ...args,
    ])
    assert.equal(result.code, 3, result.stderr)
    assert.match(result.stderr, /必须使用不同端口|1 到 65535/)
    assert.equal(fs.existsSync(workDir), false)
  }
})

test("端口空闲时预检通过", async () => {
  const { server, port } = await listen()
  await close(server)
  assert.equal(await isPortListening({ port, timeout: 300 }), false)
  await assertPortFree({ port, label: "机器人", flag: "port" })
})
