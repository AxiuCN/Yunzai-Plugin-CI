import net from "node:net"
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { EnvironmentError } from "./errors.mjs"

function encodeCommand(args) {
  const parts = [`*${args.length}\r\n`]
  for (const arg of args) {
    const value = String(arg)
    parts.push(`$${Buffer.byteLength(value)}\r\n${value}\r\n`)
  }
  return parts.join("")
}

export class RespClient {
  constructor({ host = "127.0.0.1", port = 6379 } = {}) {
    this.host = host
    this.port = port
    this.socket = null
    this.buffer = Buffer.alloc(0)
    this.waiters = []
  }

  connect(timeout = 10000) {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.host, port: this.port })
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new EnvironmentError(`Redis 连接超时 ${this.host}:${this.port}`))
      }, timeout)
      socket.once("connect", () => {
        clearTimeout(timer)
        this.socket = socket
        resolve(this)
      })
      socket.once("error", error => {
        clearTimeout(timer)
        reject(new EnvironmentError(`Redis 连接失败：${error.message}`, error))
      })
      socket.on("data", chunk => this.onData(chunk))
      socket.on("close", () => {
        for (const waiter of this.waiters.splice(0)) waiter.reject(new Error("Redis 连接已关闭"))
      })
    })
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk])
    while (this.waiters.length) {
      const parsed = this.parseOne(this.buffer)
      if (!parsed) break
      this.buffer = parsed.rest
      const waiter = this.waiters.shift()
      // RESP 的 `-ERR ...` 表示命令失败，不是返回值；跟真实客户端一样按 reject 语义处理
      if (parsed.value instanceof Error) waiter.reject(parsed.value)
      else waiter.resolve(parsed.value)
    }
  }

  parseOne(buffer) {
    if (!buffer.length) return null
    const prefix = String.fromCharCode(buffer[0])
    const lineEnd = buffer.indexOf("\r\n")
    if (lineEnd < 0) return null
    const line = buffer.subarray(1, lineEnd).toString()
    const rest = buffer.subarray(lineEnd + 2)
    if (prefix === "+") return { value: line, rest }
    if (prefix === "-") return { value: new Error(line), rest }
    if (prefix === ":") return { value: Number(line), rest }
    if (prefix === "$") {
      const length = Number(line)
      if (length === -1) return { value: null, rest }
      if (rest.length < length + 2) return null
      return { value: rest.subarray(0, length).toString(), rest: rest.subarray(length + 2) }
    }
    if (prefix === "*") {
      const count = Number(line)
      let cursor = rest
      const array = []
      for (let i = 0; i < count; i++) {
        const parsed = this.parseOne(cursor)
        if (!parsed) return null
        array.push(parsed.value)
        cursor = parsed.rest
      }
      return { value: array, rest: cursor }
    }
    return null
  }

  command(...args) {
    if (!this.socket) throw new Error("Redis 未连接")
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject })
      this.socket.write(encodeCommand(args))
    })
  }

  async ping() {
    return (await this.command("PING")) === "PONG"
  }

  async close() {
    this.socket?.destroy()
    this.socket = null
  }
}

export function resolveRedisBinary() {
  if (process.env.CI_REDIS_BIN) return process.env.CI_REDIS_BIN
  return process.platform === "win32" ? "redis-server.exe" : "redis-server"
}

export async function waitForRedis({ host = "127.0.0.1", port, timeout = 30000, signal } = {}) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeout) {
    // 已被别的原因判定失败（进程起不来等）时立刻收手，不要继续空转到超时
    if (signal?.aborted) throw new EnvironmentError("Redis 等待已取消")
    const client = new RespClient({ host, port })
    try {
      await client.connect(2000)
      await client.ping()
      await client.close()
      return
    } catch (error) {
      lastError = error
      await client.close()
      await new Promise(resolve => setTimeout(resolve, 300))
    }
  }
  throw new EnvironmentError(`Redis 未在 ${timeout}ms 内就绪：${lastError?.message || ""}`)
}

async function redisProcessId({ host = "127.0.0.1", port }) {
  const client = new RespClient({ host, port })
  try {
    await client.connect(3000)
    const info = await client.command("INFO", "server")
    const match = String(info).match(/process_id:(\d+)/)
    return match ? Number(match[1]) : null
  } catch {
    return null
  } finally {
    await client.close()
  }
}

export async function startRedis({ port, workDir, logFile }) {
  const binary = resolveRedisBinary()
  const dir = path.join(workDir, "redis")
  fs.mkdirSync(dir, { recursive: true })
  const log = fs.createWriteStream(logFile, { flags: "a" })
  const child = spawn(
    binary,
    ["--bind", "127.0.0.1", "--port", String(port), "--save", "", "--appendonly", "no", "--dir", dir],
    {
      cwd: workDir,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    },
  )
  child.stdout.pipe(log)
  child.stderr.pipe(log)
  // 起不来就立刻失败：可执行文件不存在时，waitForRedis 会白等 30 秒才报「未就绪」
  let ready = false
  const failed = new Promise((resolve, reject) => {
    child.once("error", error => {
      log.write(`[redis] spawn error: ${error.message}\n`)
      reject(
        new EnvironmentError(
          `Redis 启动失败：${error.message}（检查 CI_REDIS_BIN，或确认已安装 redis-server）`,
          error,
        ),
      )
    })
    child.once("exit", code => {
      if (ready) return
      reject(new EnvironmentError(`Redis 进程启动后即退出（code=${code}），见 redis.log`))
    })
  })
  failed.catch(() => {})
  const controller = new AbortController()
  try {
    await Promise.race([waitForRedis({ port, signal: controller.signal }), failed])
    ready = true
  } catch (error) {
    controller.abort()
    child.kill()
    throw error
  }
  // 预检与绑定之间仍有竞态：端口上应答的可能不是刚起的这个实例。
  // 对别人的 Redis 跑测试、收尾时再 SHUTDOWN，等于毁掉本机正在用的数据。
  const owner = await redisProcessId({ port })
  if (owner !== null && owner !== child.pid) {
    child.kill()
    throw new EnvironmentError(
      `Redis 端口 ${port} 上应答的是别的实例（pid=${owner}，本次启动 pid=${child.pid}），拒绝继续`,
    )
  }
  return child
}

export async function stopRedis({ port, child }) {
  // 只关自己 spawn 且仍存活的实例：child 缺省或已退出时，端口上可能是别人的 Redis
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  try {
    const client = new RespClient({ port })
    await client.connect(2000)
    await client.command("SHUTDOWN", "NOSAVE").catch(() => {})
    await client.close()
  } catch {}
  if (child && child.exitCode === null) {
    child.kill()
    await new Promise(resolve => setTimeout(resolve, 500))
    if (child.exitCode === null) child.kill("SIGKILL")
  }
}
