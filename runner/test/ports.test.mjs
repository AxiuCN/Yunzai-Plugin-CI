import test from "node:test"
import assert from "node:assert/strict"
import net from "node:net"
import { assertPortFree, isPortListening } from "../lib/process.mjs"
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
    assert.equal(await isPortListening({ port }), true)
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
  } finally {
    await close(server)
  }
})

test("端口空闲时预检通过", async () => {
  const { server, port } = await listen()
  await close(server)
  assert.equal(await isPortListening({ port, timeout: 300 }), false)
  await assertPortFree({ port, label: "机器人", flag: "port" })
})
