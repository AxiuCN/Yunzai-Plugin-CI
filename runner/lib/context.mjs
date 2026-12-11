import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import { RespClient } from "./redis.mjs"
import { TestFailure } from "./errors.mjs"

export function createContext({ peer, framework, redisPort, pluginDir, profile, log, env }) {
  const fixtureServers = []
  let redisClient

  const redis = {
    async client() {
      if (!redisClient) {
        redisClient = new RespClient({ port: redisPort })
        await redisClient.connect()
      }
      return redisClient
    },
    async get(key) {
      const client = await this.client()
      return client.command("GET", key)
    },
    async set(key, value, ...args) {
      const client = await this.client()
      return client.command("SET", key, value, ...args)
    },
    async del(...keys) {
      const client = await this.client()
      return client.command("DEL", ...keys)
    },
    async keys(pattern) {
      const client = await this.client()
      return client.command("KEYS", pattern)
    },
    async hget(key, field) {
      const client = await this.client()
      return client.command("HGET", key, field)
    },
    async hset(key, field, value) {
      const client = await this.client()
      return client.command("HSET", key, field, value)
    },
    async flushdb() {
      const client = await this.client()
      return client.command("FLUSHDB")
    },
    async command(...args) {
      const client = await this.client()
      return client.command(...args)
    },
    async close() {
      await redisClient?.close()
      redisClient = null
    },
  }

  const frameworkCtx = {
    root: framework.root,
    port: framework.port,
    url: `http://127.0.0.1:${framework.port}`,
    readFile(rel) {
      return fs.readFileSync(path.join(framework.root, rel), "utf8")
    },
    writeFile(rel, data) {
      fs.writeFileSync(path.join(framework.root, rel), data)
    },
    logs() {
      try {
        return fs.readFileSync(framework.logFile, "utf8")
      } catch {
        return ""
      }
    },
    async waitForLog(pattern, timeout = 30000) {
      const started = Date.now()
      while (Date.now() - started < timeout) {
        const text = this.logs()
        if (pattern instanceof RegExp ? pattern.test(text) : text.includes(pattern)) return true
        await new Promise(resolve => setTimeout(resolve, 200))
      }
      throw new TestFailure(`等待日志超时：${pattern}`)
    },
    async restart() {
      throw new TestFailure("v1 暂不支持 framework.restart")
    },
  }

  const httpCtx = {
    fixtureServer(handler) {
      const server = http.createServer(handler)
      return new Promise((resolve, reject) => {
        server.once("error", reject)
        server.listen(0, "127.0.0.1", () => {
          const { port } = server.address()
          const entry = {
            url: `http://127.0.0.1:${port}`,
            close: () =>
              new Promise(resolveClose => {
                server.close(() => resolveClose())
              }),
          }
          fixtureServers.push(entry)
          resolve(entry)
        })
      })
    },
  }

  return {
    peer,
    framework: frameworkCtx,
    redis,
    http: httpCtx,
    fixtures: profile.fixtures.map(dir => (path.isAbsolute(dir) ? dir : path.join(pluginDir, dir))),
    log,
    env,
    async cleanup() {
      for (const server of fixtureServers.splice(0)) await server.close().catch(() => {})
      await redis.close()
    },
  }
}
