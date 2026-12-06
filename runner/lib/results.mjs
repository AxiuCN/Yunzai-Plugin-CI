import fs from "node:fs"
import path from "node:path"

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

export function addUnit(results, { code, stdout }) {
  results.unit.ran = true
  const lines = String(stdout || "").split(/\r?\n/)
  for (const line of lines) {
    if (line.includes("⏭")) {
      results.unit.skipped++
      results.unit.skipReasons.push(line.trim())
    }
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
    unsupported: all.filter(i => i.status === "unsupported").length,
  }
  return results
}

export function writeResults(file, results) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(results, null, 2))
}
