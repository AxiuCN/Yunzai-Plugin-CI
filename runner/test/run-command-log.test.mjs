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
