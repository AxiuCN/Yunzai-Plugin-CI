import fs from "node:fs"
import path from "node:path"

/** 跳过标记：本项目的 `⏭`、node:test 的 `# SKIP`、TAP 的 `ok … # skip`。 */
const SKIP_PATTERN = /⏭|#\s*skip\b/i

export function createResults({ plugin, env }) {
  return {
    schema: 1,
    plugin: plugin || {},
    env: env || {},
    unit: { ran: false, passed: 0, failed: 0, skipped: 0, skipReasons: [] },
    e2e: [],
    summary: { passed: 0, failed: 0, skipped: 0, unsupported: 0 },
  }
}

/**
 * 汇总单测结果。`error` 表示命令没跑完（超时被杀等），此时 code 为 null，
 * 仍按失败记入结果，避免「跑挂了却没有结果文件」。
 */
export function addUnit(results, { code, stdout, stderr, error } = {}) {
  results.unit.ran = true
  const seen = new Set()
  for (const line of `${stdout || ""}\n${stderr || ""}`.split(/\r?\n/)) {
    if (!SKIP_PATTERN.test(line)) continue
    const reason = line.trim()
    if (!reason || seen.has(reason)) continue
    seen.add(reason)
    results.unit.skipped++
    results.unit.skipReasons.push(reason)
  }
  if (error) {
    results.unit.failed++
    results.unit.error = String(error)
    return
  }
  if (code === 0) results.unit.passed = Math.max(results.unit.passed, 1)
  else results.unit.failed++
}

export function addScenario(results, entry) {
  results.e2e.push(entry)
}

export function finalizeResults(results) {
  const all = results.e2e
  results.summary = {
    passed: results.unit.passed + all.filter(i => i.status === "passed").length,
    failed: results.unit.failed + all.filter(i => i.status === "failed").length,
    skipped:
      results.unit.skipped + all.filter(item => item.status === "skipped").length,
    unsupported: all.filter(item => item.status === "unsupported").length,
  }
  return results
}

export function writeResults(file, results) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(results, null, 2))
}
