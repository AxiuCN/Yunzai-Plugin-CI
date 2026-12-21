/**
 * 判断 job 是否属于「平台排队、从未分配到 runner」：conclusion 为 cancelled，
 * 没执行过任何 step，也没有 runner。
 *
 * @param {object} job GitHub Actions jobs API 返回的 job
 * @returns {boolean}
 */
export function isQueuedCancelled(job) {
  return (
    job?.conclusion === "cancelled" &&
    job?.runner_id === 0 &&
    !job?.runner_name &&
    Array.isArray(job?.steps) &&
    job.steps.length === 0
  )
}

/**
 * 判断一次 attempt 的失败是否全部来自排队取消。
 * success / skipped 不算失败；只要有一个别的（failure、timed_out、已起 runner 的 cancelled 等）
 * 就 blocking，不能自动重跑——那可能是真正的回归。
 *
 * @param {object[]} jobs
 * @returns {{ eligible: boolean, queued: object[], blocking: object[] }}
 */
export function classifyAttempt(jobs) {
  const queued = []
  const blocking = []
  for (const job of jobs) {
    if (job?.conclusion === "success" || job?.conclusion === "skipped") continue
    if (isQueuedCancelled(job)) queued.push(job)
    else blocking.push(job)
  }
  return { eligible: queued.length > 0 && blocking.length === 0, queued, blocking }
}
