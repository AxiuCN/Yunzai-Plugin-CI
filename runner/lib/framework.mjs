import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { runOrThrow, copyDir } from "./process.mjs"
import { EnvironmentError } from "./errors.mjs"

const DEFAULT_REPO = "https://github.com/TimeRainStarSky/Yunzai"

export async function cloneRepo({ repo, ref, dir, log }) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) return
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  log?.(`[prepare] clone ${repo} → ${dir}\n`)
  await runOrThrow("git", ["clone", "--depth", "1", repo, dir], { log })
  if (ref) {
    log?.(`[prepare] checkout ${ref}\n`)
    await runOrThrow("git", ["fetch", "--depth", "1", "origin", ref], { cwd: dir, log })
    await runOrThrow("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: dir, log })
  }
}

export async function cloneFramework({ dir, ref, repo = DEFAULT_REPO, log }) {
  if (fs.existsSync(path.join(dir, "app.js"))) return
  await cloneRepo({ repo, ref, dir, log })
}

export function frameworkCommit(dir) {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()
  } catch {
    return null
  }
}

export function readPackageName(dir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"))
    return pkg.name || path.basename(dir)
  } catch {
    return path.basename(dir)
  }
}

export function copyPlugin({ source, frameworkDir, name }) {
  const target = path.join(frameworkDir, "plugins", name)
  fs.rmSync(target, { recursive: true, force: true })
  copyDir(source, target, {
    exclude: [".git", "node_modules", ".dsh", ".ci-harness", "test/.test-tmp", ".test-tmp", "docs/private"],
  })
  return target
}

export function sanitizeWorkspaceConfig(frameworkDir) {
  const file = path.join(frameworkDir, "pnpm-workspace.yaml")
  if (!fs.existsSync(file)) return
  const content = fs.readFileSync(file, "utf8").replaceAll("set this to true or false", "false")
  fs.writeFileSync(file, content)
}

export function appendBuiltDependencies(frameworkDir, packages) {
  if (!packages.length) return
  const file = path.join(frameworkDir, "pnpm-workspace.yaml")
  let content = fs.readFileSync(file, "utf8")
  const block = packages.map(i => `  - ${i}`).join("\n")
  if (/onlyBuiltDependencies:\s*\n/.test(content)) {
    content = content.replace(/(onlyBuiltDependencies:\s*\n)/, `$1${block}\n`)
  } else {
    content += `\nonlyBuiltDependencies:\n${block}\n`
  }
  fs.writeFileSync(file, content)
}

export async function installDependencies({ frameworkDir, log }) {
  log?.("[install] pnpm install\n")
  const result = await runOrThrow(
    "pnpm",
    ["install", "--no-frozen-lockfile", "--reporter=append-only"],
    { cwd: frameworkDir, log },
  )
  return result
}

export function writeConfigs({ frameworkDir, profile, port, redisPort }) {
  const configDir = path.join(frameworkDir, "config", "config")
  fs.mkdirSync(configDir, { recursive: true })
  const { selfId, masterId, groups } = profile.identity
  const groupBlock = `default:
  groupCD: 0
  singleCD: 0
  onlyReplyAt: 0
  addReply: 0
  addAt: 0
  addRecall: 0
  botAlias: []
`
  // master 与 masterQQ 是两个独立字段：前者是「bot:主人」配对，后者是纯主人账号列表，
  // 框架里大量插件读 masterQQ，只写 master 会让这些逻辑在 CI 里走「无主人」分支。
  fs.writeFileSync(path.join(configDir, "other.yaml"), `master:
  - "${selfId}:${masterId}"
masterQQ:
  - "${masterId}"
blackUser: []
whiteUser: []
blackGroup: []
whiteGroup: []
`)
  fs.writeFileSync(path.join(configDir, "group.yaml"), groupBlock)
  fs.writeFileSync(path.join(configDir, "server.yaml"), `url: http://localhost:${port}
port: ${port}
redirect: https://git.trss.me/Yunzai
auth:
https:
`)
  const redisPath = process.env.CI_REDIS_BIN || "redis-server"
  fs.writeFileSync(path.join(configDir, "redis.yaml"), `path: ${JSON.stringify(redisPath)}
host: 127.0.0.1
port: ${redisPort}
username:
password:
db: 0
`)
  fs.writeFileSync(path.join(configDir, "bot.yaml"), `log_level: info
file_watch: false
cache_group_member: true
plugin_load_timeout: 120
/→#: true
`)
  if (profile.config) {
    const source = path.join(profile.pluginDir, profile.config)
    if (!fs.existsSync(source)) throw new EnvironmentError(`profile.config 不存在：${source}`)
    for (const name of fs.readdirSync(source)) {
      if (!name.endsWith(".yaml")) continue
      const text = fs
        .readFileSync(path.join(source, name), "utf8")
        .replaceAll("${SELF_ID}", selfId)
        .replaceAll("${MASTER_ID}", masterId)
        .replaceAll("${PORT}", String(port))
        .replaceAll("${REDIS_PORT}", String(redisPort))
        .replaceAll("${APP_ROOT}", frameworkDir)
      fs.writeFileSync(path.join(configDir, name), text)
    }
  }
  return groups
}
