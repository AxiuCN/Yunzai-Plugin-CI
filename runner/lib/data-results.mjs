import fs from "node:fs"
import path from "node:path"

/**
 * data 模式的结果。刻意与 results.json 分开：mode 标明这不是一次 CI 验证，
 * 避免「unit=0、e2e=0、退出码 0」被当成全绿。
 */
export function createDataResults({ plugin, script, env = null }) {
  return {
    schema: 1,
    mode: "data",
    plugin: plugin || {},
    env,
    script: { path: script, code: null, ms: 0, timedOut: false },
    data: { path: null, synced: false },
    ok: false,
  }
}

export function finishDataResults(results, { code, ms, timedOut = false, interrupted = false }) {
  results.script.code = code
  results.script.ms = ms
  results.script.timedOut = Boolean(timedOut)
  // interrupted：被 Ctrl+C / SIGTERM 主动终止，既不是成功也不是测试失败
  if (interrupted) results.script.interrupted = true
  results.ok = code === 0 && !timedOut && !interrupted
  return results
}

export function writeDataResults(file, results) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(results, null, 2))
}
