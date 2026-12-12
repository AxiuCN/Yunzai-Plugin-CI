import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { runOrThrow, copyDir } from "./process.mjs"
import { ContractError, EnvironmentError } from "./errors.mjs"

const DEFAULT_REPO = "https://github.com/TimeRainStarSky/Yunzai"
const CLONE_TIMEOUT = 5 * 60 * 1000
const INSTALL_TIMEOUT = 15 * 60 * 1000
/** 只有 commit SHA 才 detach；分支/标签走 `--branch`，与用户 `git clone -b` 的形态一致。 */
const COMMIT_SHA = /^[0-9a-f]{7,40}$/i

async function runGit(args, options = {}) {
  try {
    return await runOrThrow("git", args, { timeout: CLONE_TIMEOUT, ...options })
  } catch (error) {
    if (error?.timedOut) {
      throw new EnvironmentError(`git ${args[0]} 超时（${Math.round((options.timeout ?? CLONE_TIMEOUT) / 1000)}s）：检查网络或仓库地址`, error)
    }
    throw error
  }
}

export async function cloneRepo({ repo, ref, dir, submodules = false, log }) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) return
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  log?.(`[prepare] clone ${repo}${ref ? ` @ ${ref}` : ""} → ${dir}\n`)
  const cloneArgs = ["clone", "--quiet", "--depth", "1"]
  if (!ref) {
    await runGit([...cloneArgs, repo, dir], { log })
  } else if (COMMIT_SHA.test(ref)) {
    await runGit([...cloneArgs, repo, dir], { log })
    log?.(`[prepare] checkout ${ref}\n`)
    await runGit(["fetch", "--quiet", "--depth", "1", "origin", ref], { cwd: dir, log })
    await runGit(["checkout", "--quiet", "--detach", "FETCH_HEAD"], { cwd: dir, log })
  } else {
    await runGit([...cloneArgs, "--branch", ref, repo, dir], { log })
  }
  if (submodules) {
    log?.("[prepare] submodule update\n")
    await runGit(["submodule", "update", "--init", "--recursive", "--depth", "1"], {
      cwd: dir,
      log,
    })
  }
}

export async function cloneFramework({ dir, ref, repo = DEFAULT_REPO, log }) {
  if (fs.existsSync(path.join(dir, "app.js"))) return
  await cloneRepo({ repo, ref, dir, log })
}


/**
 * 克隆 profile.companions 声明的仓库。抽出来是为了让「companion 的 submodules 有没有真的传下去」
 * 能被单测盯住——之前 CLI 里漏传，配置写了也不生效。
 */
export async function cloneCompanions({ companions, frameworkDir, log, clone = cloneRepo }) {
  for (const companion of companions) {
    if (!companion?.repo || !companion?.dir) {
      throw new ContractError("companions 需要 repo 与 dir")
    }
    await clone({
      repo: companion.repo,
      ref: companion.ref || null,
      dir: path.join(frameworkDir, "plugins", companion.dir),
      submodules: companion.submodules === true,
      log,
    })
  }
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

/**
 * 插件安装目录名：只留安全字符，并拒绝 `.` / `..` / 空 / 以点开头。
 * 包名或 installDir 来自仓库内容，拼接后 `plugins/..` 会指到 frameworkDir，
 * 而 copyPlugin 会先递归删掉目标目录——那是删库级别的误伤。
 */
/** Windows 保留设备名：以这些名字命名的目录会被当成设备，无法正常创建/删除。 */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export function pluginDirName(value, { source = "插件包名" } = {}) {
  const name = String(value ?? "").replace(/[^A-Za-z0-9._-]/g, "__")
  if (!name || name === "." || name === ".." || name.startsWith(".")) {
    throw new ContractError(
      `${source}不能作为插件目录名：${value}；请在 ci/profile.mjs 里写合法的 plugin.installDir`,
    )
  }
  // Windows 会忽略末尾的点：`foo.` 与 `foo` 落到同一个目录，删目标时可能误删已有目录
  if (name.endsWith(".")) {
    throw new ContractError(`${source}不能以点结尾（Windows 会忽略末尾的点）：${value}`)
  }
  // `con` / `con.txt` 这类在 Windows 上是设备名，不是目录
  if (WINDOWS_RESERVED.test(name.split(".")[0])) {
    throw new ContractError(`${source}是 Windows 保留设备名：${value}`)
  }
  return name
}

export function copyPlugin({ source, frameworkDir, name }) {
  // 二道保险：即便调用方漏了校验，也不让目标目录指到 plugins/ 之外
  const safeName = pluginDirName(name, { source: "插件目录名" })
  const target = path.join(frameworkDir, "plugins", safeName)
  if (path.relative(source, target) === "") {
    throw new EnvironmentError("插件源目录与安装目录相同，请使用独立的测试框架")
  }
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

/** pnpm install 的参数；registry 只在显式配置时覆盖（默认沿用框架自己的 .npmrc）。 */
export function installArgs({ registry = "" } = {}) {
  const args = ["install", "--no-frozen-lockfile", "--reporter=append-only"]
  if (registry) args.push(`--registry=${registry}`)
  return args
}

export async function installDependencies({
  frameworkDir,
  log,
  registry = process.env.CI_NPM_REGISTRY || "",
}) {
  log?.(`[install] pnpm install${registry ? `（registry=${registry}）` : ""}\n`)
  try {
    return await runOrThrow(
      "pnpm",
      installArgs({ registry }),
      // pnpm 在 Windows 上是 .cmd，只能经 shell 执行；参数是固定字面量，不拼用户输入
      { cwd: frameworkDir, log, timeout: INSTALL_TIMEOUT, shell: process.platform === "win32" },
    )
  } catch (error) {
    if (error?.timedOut) {
      throw new EnvironmentError(`pnpm install 超过 ${INSTALL_TIMEOUT / 60000} 分钟未结束`, error)
    }
    throw error
  }
}

/** profile.env 的占位符替换：返回可直接注入 bot / 单测进程的环境变量。 */
export function resolveProfileEnv(env = {}, vars = {}) {
  const output = {}
  for (const [key, value] of Object.entries(env)) {
    output[key] = String(value).replace(/\$\{([A-Z_]+)\}/g, (match, name) => {
      if (vars[name] === undefined) {
        throw new ContractError(`profile.env.${key} 引用了未知占位符 ${match}`)
      }
      return String(vars[name])
    })
  }
  return output
}

/**
 * 把 profile.pluginConfig 下的 yaml 覆盖到安装后的插件 config/ 目录。
 * 用于「插件自己读 config/config.yaml、没有环境变量入口」的情况。
 */
export function writePluginConfig({ installedPlugin, profile, vars }) {
  if (!profile.pluginConfig) return null
  const source = path.join(profile.pluginDir, profile.pluginConfig)
  if (!fs.existsSync(source)) throw new EnvironmentError(`profile.pluginConfig 不存在：${source}`)
  const target = path.join(installedPlugin, "config")
  fs.mkdirSync(target, { recursive: true })
  let copied = 0
  for (const name of fs.readdirSync(source)) {
    if (!name.endsWith(".yaml")) continue
    const text = fs
      .readFileSync(path.join(source, name), "utf8")
      .replace(/\$\{([A-Z_]+)\}/g, (match, key) => (vars[key] === undefined ? match : String(vars[key])))
    fs.writeFileSync(path.join(target, name), text)
    copied++
  }
  return { dir: target, copied }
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
