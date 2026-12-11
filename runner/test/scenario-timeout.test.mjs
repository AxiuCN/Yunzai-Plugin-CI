import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { runScenario, loadScenario } from "../lib/scenario.mjs"
import { TestFailure } from "../lib/errors.mjs"

test("场景超时会 abort signal 并标记 timedOut", async () => {
  let aborted = false
  const scenario = {
    file: "fake.e2e.mjs",
    meta: { name: "超时", timeout: 50 },
    run: ctx =>
      new Promise((_, reject) => {
        ctx.signal.addEventListener("abort", () => {
          aborted = true
          reject(new Error("aborted"))
        })
      }),
  }
  const entry = await runScenario({
    scenario,
    ctx: { peer: { frameTail: () => "" } },
    defaultTimeout: 50,
  })
  assert.equal(entry.status, "failed")
  assert.equal(entry.timedOut, true)
  assert.equal(aborted, true)
})
test("场景模块加载卡住时按超时失败，不挂住整轮运行", { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-load-"))
  const file = path.join(dir, "hang.e2e.mjs")
  fs.writeFileSync(file, "await new Promise(() => {})\nexport default async () => {}\n")
  const started = Date.now()
  try {
    await assert.rejects(
      loadScenario(file, { timeout: 300 }),
      (error) => error instanceof TestFailure && /加载超时/.test(error.message),
    )
    assert.ok(Date.now() - started < 5000, `超时没有生效：${Date.now() - started}ms`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
