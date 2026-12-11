import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createLogger } from "../lib/log.mjs"

test("close() 返回时所有日志都已落盘", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-log-"))
  const file = path.join(dir, "runner.log")
  const lines = 3000
  const log = createLogger({ file, echo: false })
  try {
    for (let i = 0; i < lines; i++) log.info(`${i}-${"x".repeat(200)}`)
    await log.close()
    const text = fs.readFileSync(file, "utf8")
    const written = text.split("\n").filter(Boolean).length
    assert.equal(written, lines, `落盘少了 ${lines - written} 行`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
