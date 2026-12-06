import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { frameworkCommit } from "./framework.mjs"

function tryExec(command, args) {
  try {
    return execFileSync(command, args, { encoding: "utf8", timeout: 10000 }).trim()
  } catch {
    return null
  }
}

function chromeVersion() {
  const candidates = {
    linux: ["google-chrome", "chromium", "chromium-browser"],
    darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
    win32: [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ],
  }[process.platform] || []
  for (const command of candidates) {
    const version = tryExec(command, ["--version"])
    if (version) return version
  }
  return null
}

export function writeEnv({ file, extra = {} }) {
  const env = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    ci: {
      workflowRef: process.env.CI_WORKFLOW_REF || process.env.GITHUB_WORKFLOW_REF || null,
      workflowSha: process.env.CI_WORKFLOW_SHA || process.env.GITHUB_SHA || null,
      runId: process.env.GITHUB_RUN_ID || null,
    },
    chrome: chromeVersion(),
    ...extra,
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(env, null, 2))
  return env
}

export { frameworkCommit }
