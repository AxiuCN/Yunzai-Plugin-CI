import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { classifyAttempt } from "./lib/queue-cancel.mjs"

const API_VERSION = "2022-11-28"

function summary(text) {
  const target = process.env.GITHUB_STEP_SUMMARY
  if (target) fs.appendFileSync(target, `${text}\n`)
}

function notice(text) {
  console.log(text)
  console.log(`::notice title=Self Test 排队自动重跑::${text}`)
  summary(text)
}

function label(job) {
  return String(job.name ?? "(未命名)").replace(/[\r\n]+/g, " ").slice(0, 200)
}

async function github(url, { method = "GET", body } = {}) {
  const response = await fetch(url, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": API_VERSION,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
  })
  if (!response.ok) {
    const text = await response.text().catch(() => "")
    throw new Error(`GitHub API ${response.status}：${text.slice(0, 300)}`)
  }
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

async function attemptJobs(api, repo, runId, attempt) {
  const jobs = []
  for (let page = 1; ; page++) {
    const data = await github(`${api}/repos/${repo}/actions/runs/${runId}/attempts/${attempt}/jobs?per_page=100&page=${page}`)
    jobs.push(...data.jobs)
    if (data.jobs.length === 0 || jobs.length >= data.total_count) return jobs
  }
}

async function main() {
  const api = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "")
  const repo = process.env.GITHUB_REPOSITORY || ""
  const runId = process.env.TARGET_RUN_ID || ""
  const attempt = Number(process.env.TARGET_RUN_ATTEMPT)

  if (!repo || !/^\d+$/.test(runId) || !Number.isInteger(attempt) || attempt < 1) {
    throw new Error("缺少 TARGET_RUN_ID / TARGET_RUN_ATTEMPT / GITHUB_REPOSITORY")
  }
  if (attempt !== 1) {
    console.log(`run #${runId} 是 attempt ${attempt}：自动重跑只在 attempt 1 触发一次，跳过。`)
    return
  }

  const runUrl = `${api}/repos/${repo}/actions/runs/${runId}`
  let run = await github(runUrl)
  if (run.status !== "completed" || run.conclusion !== "failure" || run.run_attempt !== attempt) {
    console.log(`run #${runId} 当前是 attempt ${run.run_attempt} / ${run.status} / ${run.conclusion}，跳过。`)
    return
  }

  const jobs = await attemptJobs(api, repo, runId, attempt)
  const verdict = classifyAttempt(jobs)
  if (!verdict.eligible) {
    console.log(`run #${runId} 不是纯平台排队取消，不自动重跑。`)
    for (const job of verdict.blocking) {
      console.log(`- 有实质结果的 job：${label(job)}（${job.conclusion ?? job.status}）`)
    }
    for (const job of verdict.queued) console.log(`- 排队取消的 job：${label(job)}`)
    summary(`run [#${runId}](${run.html_url}) 的失败含非排队原因，未自动重跑。`)
    return
  }

  // 从读取到调用之间，维护者可能已经手动 rerun；动作前再确认仍是 attempt 1。
  run = await github(runUrl)
  if (run.status !== "completed" || run.conclusion !== "failure" || run.run_attempt !== attempt) {
    console.log(`run #${runId} 在检查期间已变为 attempt ${run.run_attempt} / ${run.status} / ${run.conclusion}，跳过。`)
    return
  }

  await github(`${runUrl}/rerun-failed-jobs`, { method: "POST", body: {} })
  notice(`Self Test run [#${runId}](${run.html_url}) 只有排队取消的 job（${verdict.queued.map(label).join("、")}），已自动重跑一次。第二次再失败不会自动重跑。`)
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (invokedDirectly) {
  main().catch(error => {
    console.error(error?.message || error)
    process.exitCode = 1
  })
}
