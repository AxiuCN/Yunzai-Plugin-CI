import test from "node:test"
import assert from "node:assert/strict"
import http from "node:http"
import path from "node:path"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "auto-rerun.mjs")

const failedRun = {
  status: "completed",
  conclusion: "failure",
  run_attempt: 1,
  html_url: "https://example.test/actions/runs/123",
}

const queuedJob = {
  name: "Smoke (macOS, opt-in) / macos-latest / node26 / macos",
  conclusion: "cancelled",
  status: "completed",
  runner_id: 0,
  runner_name: "",
  steps: [],
}

/** 起一个本地假 API，按请求路径交给 handler；run 脚本用 TARGET_RUN_ID=123。 */
async function runScript(handler) {
  const requests = []
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1")
    let body = ""
    req.on("data", chunk => { body += chunk })
    req.on("end", () => {
      const entry = { method: req.method, path: url.pathname, body }
      requests.push(entry)
      handler(entry, res)
    })
  })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const port = server.address().port
  const child = spawn(process.execPath, [script], {
    env: {
      ...process.env,
      GITHUB_API_URL: `http://127.0.0.1:${port}`,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_TOKEN: "test-token",
      TARGET_RUN_ID: "123",
      TARGET_RUN_ATTEMPT: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  let stdout = ""
  let stderr = ""
  child.stdout.on("data", chunk => { stdout += chunk })
  child.stderr.on("data", chunk => { stderr += chunk })
  const code = await new Promise(resolve => child.on("close", resolve))
  server.close()
  server.closeAllConnections()
  return { code, stdout, stderr, requests }
}

function json(res, body, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" })
  res.end(JSON.stringify(body))
}

test("只有排队取消时自动调 rerun-failed-jobs 一次（201 空响应也算成功）", async () => {
  const result = await runScript((req, res) => {
    if (req.method === "GET" && req.path === "/repos/o/r/actions/runs/123") return json(res, failedRun)
    if (req.method === "GET" && req.path === "/repos/o/r/actions/runs/123/attempts/1/jobs") {
      return json(res, { total_count: 2, jobs: [queuedJob, { conclusion: "success" }] })
    }
    if (req.method === "POST" && req.path === "/repos/o/r/actions/runs/123/rerun-failed-jobs") {
      res.writeHead(201)
      return res.end()
    }
    throw new Error(`unexpected request ${req.method} ${req.path}`)
  })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(result.requests.filter(req => req.method === "POST").length, 1)
  assert.match(result.stdout, /已自动重跑一次/)
})

test("混有真实失败时不调用重跑接口", async () => {
  const result = await runScript((req, res) => {
    if (req.path.endsWith("/jobs")) {
      return json(res, { total_count: 2, jobs: [queuedJob, { name: "unit", conclusion: "failure", steps: [{}] }] })
    }
    if (req.method === "GET") return json(res, failedRun)
    throw new Error("不应调用 rerun")
  })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(result.requests.filter(req => req.method === "POST").length, 0)
  assert.match(result.stdout, /不自动重跑/)
})

test("run 已变成 attempt 2 就跳过，不读 jobs 也不重跑", async () => {
  const result = await runScript((req, res) => {
    assert.equal(req.method, "GET")
    assert.equal(req.path, "/repos/o/r/actions/runs/123")
    return json(res, { ...failedRun, run_attempt: 2 })
  })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(result.requests.length, 1)
  assert.match(result.stdout, /跳过/)
})

test("兼容旧接口的空响应：成功响应无正文不报错", async () => {
  const result = await runScript((req, res) => {
    if (req.path.endsWith("/jobs")) return json(res, { total_count: 1, jobs: [queuedJob] })
    if (req.method === "GET") return json(res, failedRun)
    res.writeHead(204)
    res.end()
  })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(result.requests.filter(req => req.method === "POST").length, 1)
})

test("重跑接口报错时脚本以非 0 退出（不假装成功）", async () => {
  const result = await runScript((req, res) => {
    if (req.path.endsWith("/jobs")) return json(res, { total_count: 1, jobs: [queuedJob] })
    if (req.method === "GET") return json(res, failedRun)
    return json(res, { message: "Resource not accessible by integration" }, 403)
  })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /403/)
})
