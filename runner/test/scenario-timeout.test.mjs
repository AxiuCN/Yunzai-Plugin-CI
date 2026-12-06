import test from "node:test"
import assert from "node:assert/strict"
import { runScenario } from "../lib/scenario.mjs"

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
