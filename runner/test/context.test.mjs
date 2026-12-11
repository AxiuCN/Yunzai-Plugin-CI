import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { createContext } from "../lib/context.mjs"

function makeContext(log = { info() {}, warn() {} }) {
  return createContext({
    peer: {},
    framework: { root: process.cwd(), port: 25360, logFile: path.join(process.cwd(), "bot.log") },
    redisPort: 63790,
    pluginDir: process.cwd(),
    profile: { fixtures: [] },
    log,
    env: { node: process.version },
  })
}

test("framework 暴露 root / port / url", () => {
  const ctx = makeContext()
  assert.equal(ctx.framework.port, 25360)
  assert.equal(ctx.framework.url, "http://127.0.0.1:25360")
  assert.equal(typeof ctx.framework.readFile, "function")
})

test("ctx.log 透传 info / warn / error", () => {
  const calls = []
  const log = {
    info: (...a) => calls.push(["info", ...a]),
    warn: (...a) => calls.push(["warn", ...a]),
    error: (...a) => calls.push(["error", ...a]),
  }
  const ctx = makeContext(log)
  ctx.log.info("a")
  ctx.log.warn("b")
  ctx.log.error("c")
  assert.deepEqual(calls, [["info", "a"], ["warn", "b"], ["error", "c"]])
})
