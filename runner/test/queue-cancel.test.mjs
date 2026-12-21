import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { classifyAttempt, isQueuedCancelled } from "../lib/queue-cancel.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..")

const queuedJob = (over = {}) => ({
  name: "Smoke (macOS, opt-in) / macos-latest / node26 / macos",
  conclusion: "cancelled",
  status: "completed",
  runner_id: 0,
  runner_name: "",
  steps: [],
  ...over,
})

test("只把 0 step、未分配 runner 的 cancelled 当作排队取消", () => {
  assert.equal(isQueuedCancelled(queuedJob()), true)
  assert.equal(isQueuedCancelled(queuedJob({ steps: [{ name: "Set up job", conclusion: "cancelled" }] })), false)
  assert.equal(isQueuedCancelled(queuedJob({ runner_id: 5, runner_name: "macos" })), false)
  assert.equal(isQueuedCancelled(queuedJob({ conclusion: "failure" })), false)
  assert.equal(isQueuedCancelled(queuedJob({ steps: undefined })), false)
})

test("所有非成功 job 都是排队取消时才可自动重跑", () => {
  const verdict = classifyAttempt([{ conclusion: "success" }, queuedJob(), { conclusion: "skipped" }])
  assert.equal(verdict.eligible, true)
  assert.equal(verdict.queued.length, 1)
  assert.deepEqual(verdict.blocking, [])
})

test("有真实失败就绝不自动重跑", () => {
  const verdict = classifyAttempt([{ conclusion: "success" }, queuedJob(), { name: "unit", conclusion: "failure" }])
  assert.equal(verdict.eligible, false)
  assert.equal(verdict.blocking.length, 1)
})

test("起过 step 的 cancelled 不算排队取消", () => {
  const verdict = classifyAttempt([queuedJob({ steps: [{ name: "Set up job", conclusion: "cancelled" }] })])
  assert.equal(verdict.eligible, false)
  assert.equal(verdict.queued.length, 0)
  assert.equal(verdict.blocking.length, 1)
})

test("起了 runner 的 cancelled 不算排队取消", () => {
  const verdict = classifyAttempt([queuedJob({ runner_id: 5, runner_name: "macos" })])
  assert.equal(verdict.eligible, false)
  assert.equal(verdict.queued.length, 0)
})

test("全是成功不算可重跑", () => {
  assert.equal(classifyAttempt([{ conclusion: "success" }]).eligible, false)
})

test("workflow 只在 Self Test 的首次 attempt 失败时触发，并带 actions: write", () => {
  const text = fs.readFileSync(path.join(root, ".github", "workflows", "auto-rerun.yml"), "utf8")
  assert.match(text, /workflow_run:/)
  assert.match(text, /workflows:\s*\["Self Test"\]/)
  assert.match(text, /types:\s*\[completed\]/)
  assert.match(text, /run_attempt\s*==\s*1/)
  assert.match(text, /path\s*==\s*'\.github\/workflows\/self-test\.yml'/)
  assert.match(text, /actions:\s*write/)
})
