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

/** Windows 的可执行文件不向 stdout 打版本，只能读文件版本资源。 */
function windowsFileVersion(file) {
  const script = `(Get-Item -LiteralPath '${file.replaceAll("'", "''")}').VersionInfo.ProductVersion`
  try {
    const value = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
      encoding: "utf8",
      timeout: 15000,
      windowsHide: true,
    }).trim()
    return value || null
  } catch {
    return null
  }
}

function chromeVersion() {
  const candidates = {
    linux: ["google-chrome", "chromium", "chromium-browser"],
    darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  }[process.platform] || []
  for (const command of candidates) {
    const version = tryExec(command, ["--version"])
    if (version) return version
  }
  if (process.platform === "win32") {
    const browsers = [
      ["Google Chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"],
      ["Google Chrome", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"],
      ["Microsoft Edge", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"],
      ["Microsoft Edge", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"],
    ]
    for (const [name, file] of browsers) {
      if (!fs.existsSync(file)) continue
      const version = windowsFileVersion(file)
      if (version) return `${name} ${version}`
    }
  }
  return null
}

/**
 * 归一化 sha256：只留十六进制字符，长度不对就当没给。
 * Git Bash 的 sha256sum 遇到 Windows 路径会给整行加转义前缀，直接原样记录会带进脏字符。
 */
export function normalizeSha256(value) {
  const hex = String(value || "").replace(/[^0-9a-f]/gi, "").toLowerCase()
  return hex.length === 64 ? hex : null
}

/** pnpm 实际版本：浮动依赖，出问题时得能对着 env.json 看是哪一版。 */
export function pnpmVersion() {
  try {
    return execFileSync("pnpm", ["--version"], {
      encoding: "utf8",
      timeout: 20000,
      shell: process.platform === "win32",
      windowsHide: true,
    }).trim() || null
  } catch {
    return null
  }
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
