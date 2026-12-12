import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parseArgs } from "./lib/args.mjs"
import { createLogger } from "./lib/log.mjs"
import { loadProfile } from "./lib/profile.mjs"
import {
  cloneFramework,
  cloneCompanions,
  copyPlugin,
  readPackageName,
  writeConfigs,
  writePluginConfig,
  resolveProfileEnv,
  pluginDirName,
  appendBuiltDependencies,
  sanitizeWorkspaceConfig,
  installDependencies,
  frameworkCommit,
} from "./lib/framework.mjs"
import { startRedis, stopRedis, RespClient } from "./lib/redis.mjs"
import { startBot, stopBot } from "./lib/bot.mjs"
import { OneBotPeer } from "./peer/peer.mjs"
import { createContext } from "./lib/context.mjs"
import { discoverScenarios, loadScenario, runScenario } from "./lib/scenario.mjs"
import {
  createResults,
  addUnit,
  addScenario,
  finalizeResults,
  writeResults,
} from "./lib/results.mjs"
import { writeEnv, normalizeSha256, pnpmVersion } from "./lib/env.mjs"
import { ContractError, EnvironmentError, TestFailure } from "./lib/errors.mjs"
import { runCommand, assertPortFree } from "./lib/process.mjs"
import { prepareWorkDir, removeWorkDir } from "./lib/workdir.mjs"
import { judgeDeadTest } from "./lib/dead-test.mjs"
import { resolveDataScript } from "./lib/data-script.mjs"
import { assertDataPath, syncDataBack } from "./lib/data-sync.mjs"
import {
  createDataResults,
  finishDataResults,
  writeDataResults,
} from "./lib/data-results.mjs"

// 单测与 e2e 必须在同一时区：插件里大量按北京时间写的断言，在 UTC 的 runner 上会红。
// 只在未显式指定时补默认值，调用方自己设了 TZ 就尊重。
process.env.TZ ??= "Asia/Shanghai"

const args = parseArgs()
const command = args._[0] || "run"

// Ctrl+C / 外部终止时走同一套 teardown：否则 finally 不执行，Redis、bot、数据脚本都会留在本机
let abortHandler = null
let interrupted = null
function onSignal(signal) {
  interrupted = signal
  const handler = abortHandler
  abortHandler = null
  const code = signal === "SIGINT" ? 130 : 143
  // 协作清理最长等 15 秒；清理卡住就硬退，别让 Ctrl+C 看起来没反应
  const force = setTimeout(() => process.exit(code), 15000)
  force.unref?.()
  if (!handler) return process.exit(code)
  Promise.resolve()
    .then(handler)
    .catch(() => {})
    .finally(() => process.exit(code))
}
// 只注册当前平台真的有的信号：SIGBREAK 只存在于 Windows，
// 在 Linux 上 process.on("SIGBREAK") 会抛 ERR_UNKNOWN_SIGNAL。
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) {
  if (!(signal in os.constants.signals)) continue
  process.on(signal, () => onSignal(signal))
}

function portArg(name, fallback) {
  const port = Number(args[name] ?? fallback)
  if (args[name] === true || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ContractError(`--${name} 必须是 1 到 65535 之间的整数`)
  }
  return port
}

function numberArg(name, fallback) {
  if (args[name] === undefined) return fallback
  const value = Number(args[name])
  if (!Number.isFinite(value)) throw new ContractError(`--${name} 必须是数字`)
  return value
}


/** 统一退出：--expect-exit 用于负例自测。 */
function finish(exitCode) {
  // 被中断时不按测试结果码退，避免「Ctrl+C 之后报了 1」这种误导
  if (interrupted) {
    const code = interrupted === "SIGINT" ? 130 : 143
    console.error(`已中断（${interrupted}），退出码 ${code}`)
    process.exit(code)
  }
  const expected = args["expect-exit"] === undefined ? null : Number(args["expect-exit"])
  if (expected !== null) {
    if (exitCode === expected) {
      console.log(`expect-exit 匹配：${exitCode}`)
      process.exit(0)
    }
    console.error(`expect-exit 不匹配：实际 ${exitCode}，期望 ${expected}`)
    process.exit(1)
  }
  process.exit(exitCode)
}

/** 契约错误 3、环境错误 2、其余 1（见 docs/契约.md「退出码」）。 */
function exitCodeOf(error, stage) {
  if (error instanceof ContractError) return 3
  if (error instanceof EnvironmentError) return 2
  if (["prepare", "install", "boot"].includes(stage)) return 2
  return 1
}

/** 测试模式：prepare → install → boot → unit → e2e → collect → teardown。 */
async function runTests() {
  const pluginDir = path.resolve(args["plugin-dir"] || ".")
  if (!fs.existsSync(path.join(pluginDir, "package.json"))) {
    throw new ContractError(`插件目录缺少 package.json：${pluginDir}`)
  }
  // 本地默认避开生产端口，云端由 workflow 显式指定 2536 / 6379。
  const port = portArg("port", 25360)
  const redisPort = portArg("redis-port", 63790)
  if (port === redisPort) throw new ContractError("机器人和 Redis 必须使用不同端口")
  const workDir = path.resolve(args["work-dir"] || path.join(os.tmpdir(), "yunzai-ci-work"))
  // 必须在写任何日志之前校验：拒绝的目录一个字节都不碰
  prepareWorkDir(workDir)
  const logsDir = path.join(workDir, "logs")
  fs.mkdirSync(logsDir, { recursive: true })
  const logFile = path.join(logsDir, "runner.log")
  const log = createLogger({ file: logFile })
  const keep = Boolean(args.keep) || process.env.CI_KEEP === "1"
  const startedAt = Date.now()

  let redisChild
  let bot
  let peer
  let context
  let exitCode = 0
  let stage = "contract"

  abortHandler = async () => {
    log.warn("收到中断信号，开始清理")
    await context?.cleanup().catch(() => {})
    await peer?.close().catch(() => {})
    await stopBot({
      child: bot?.child,
      stream: bot?.stream,
      port,
      log: message => log.info(String(message).trim()),
    }).catch(() => {})
    await stopRedis({ port: redisPort, child: redisChild }).catch(() => {})
    log.info(`耗时：${Date.now() - startedAt}ms（中断）`)
    await log.close()
  }

  try {
    const profile = await loadProfile({
      pluginDir,
      profilePath: args.profile || "ci/profile.mjs",
      explicit: Boolean(args.profile),
    })
    stage = "prepare"
    for (const tool of profile.tools) {
      if (tool !== "ffmpeg") throw new ContractError(`profile.tools 暂不支持：${tool}`)
      const result = await runCommand("ffmpeg", ["-version"], { timeout: 15000 })
      if (result.code !== 0) {
        throw new EnvironmentError("profile.tools 声明了 ffmpeg，但环境里找不到可用的 ffmpeg")
      }
    }
    const platformLabel = process.env.CI_PLATFORMS || "linux+windows"
    const reducedMatrix = ["1", "true"].includes(process.env.CI_MATRIX_REDUCED)
    const extendedMatrix = ["1", "true"].includes(process.env.CI_MATRIX_EXTENDED)
    log.info(`插件：${pluginDir}`)
    log.info(`工作目录：${workDir}`)
    log.info(
      `平台矩阵：${platformLabel}${reducedMatrix ? "（reduced matrix，非默认两平台）" : ""}${extendedMatrix ? "（extended，含 macOS）" : ""}`,
    )

    await assertPortFree({ port, label: "机器人", flag: "port" })
    await assertPortFree({ port: redisPort, label: "Redis", flag: "redis-port" })
    redisChild = await startRedis({
      port: redisPort,
      workDir,
      logFile: path.join(logsDir, "redis.log"),
    })
    log.info(`Redis 已启动 :${redisPort}`)

    stage = "prepare"
    const frameworkDir = args["framework-dir"]
      ? path.resolve(args["framework-dir"])
      : path.join(workDir, "framework")
    if (args["framework-dir"]) {
      if (!fs.existsSync(path.join(frameworkDir, "app.js"))) {
        throw new ContractError(`--framework-dir 不是框架目录：${frameworkDir}`)
      }
      log.info(`复用框架目录：${frameworkDir}`)
    } else {
      await cloneFramework({
        dir: frameworkDir,
        ref: args["framework-ref"] || profile.framework.ref || null,
        log: message => log.info(String(message).trim()),
      })
    }

    await cloneCompanions({
      companions: profile.companions,
      frameworkDir,
      log: message => log.info(String(message).trim()),
    })

    const sourceDir = path.join(pluginDir, profile.plugin.dir || ".")
    const pluginName = readPackageName(sourceDir)
    // 默认装到 package.json 的 name；与仓库目录名不同时用 installDir 覆盖。两者都要过段名校验
    const installName = pluginDirName(profile.plugin.installDir || pluginName, {
      source: "插件包名",
    })
    const installedPlugin = copyPlugin({
      source: sourceDir,
      frameworkDir,
      name: installName,
    })
    log.info(`插件已复制到 ${installedPlugin}`)

    const vars = {
      APP_ROOT: frameworkDir,
      PLUGIN_ROOT: sourceDir,
      PORT: String(port),
      REDIS_PORT: String(redisPort),
      SELF_ID: profile.identity.selfId,
      MASTER_ID: profile.identity.masterId,
      WORK_DIR: workDir,
    }
    const profileEnv = resolveProfileEnv(profile.env, vars)
    sanitizeWorkspaceConfig(frameworkDir)
    appendBuiltDependencies(frameworkDir, profile.install.builtDependencies)
    writeConfigs({ frameworkDir, profile, port, redisPort })
    const pluginConfig = writePluginConfig({ installedPlugin, profile, vars })
    if (pluginConfig) log.info(`插件配置已覆盖 ${pluginConfig.copied} 个文件 → ${pluginConfig.dir}`)
    if (Object.keys(profileEnv).length) {
      log.info(`profile.env 注入 ${Object.keys(profileEnv).join(", ")}`)
    }
    stage = "install"
    if (args["skip-install"]) {
      log.info("[install] 跳过（--skip-install）")
    } else {
      await installDependencies({
        frameworkDir,
        log: message => log.info(String(message).trimEnd()),
      })
    }

    stage = "boot"
    bot = await startBot({
      frameworkDir,
      port,
      env: profileEnv,
      logFile: path.join(logsDir, "bot.log"),
      log: message => log.info(String(message).trim()),
    })

    peer = new OneBotPeer({
      url: `ws://127.0.0.1:${port}/OneBotv11`,
      identity: profile.identity,
      log: message => log.info(String(message).trim()),
      frameFile: path.join(logsDir, "peer-frames.jsonl"),
      mediaDir: path.join(logsDir, "media"),
      expectTimeout: profile.e2e.timeouts.expect,
    })
    await peer.connect()
    await peer.waitReady()
    stage = "test"
    log.info("peer 握手完成")

    const env = writeEnv({
      file: path.join(logsDir, "env.json"),
      extra: {
        framework: { commit: frameworkCommit(frameworkDir) },
        tools: {
          pnpm: pnpmVersion(),
          npmRegistry: process.env.CI_NPM_REGISTRY || null,
        },
        redis: {
          version: await redisVersion(redisPort),
          source: process.env.CI_REDIS_SOURCE || null,
          commit: process.env.CI_REDIS_COMMIT || null,
          sha256: normalizeSha256(process.env.CI_REDIS_SHA256),
        },
        matrix: {
          node: process.version,
          os: process.platform,
          arch: process.arch,
          platforms: platformLabel,
          reduced: reducedMatrix,
          extended: extendedMatrix,
        },
        data: { key: process.env.CI_DATA_KEY || null },
      },
    })

    const results = createResults({
      plugin: { name: pluginName, dir: sourceDir, commit: process.env.GITHUB_SHA || null },
      env,
    })

    const pkg = JSON.parse(fs.readFileSync(path.join(sourceDir, "package.json"), "utf8"))
    if (pkg?.scripts?.test) {
      log.info("[unit] pnpm test")
      let unit
      try {
        unit = await runCommand("pnpm", ["test"], {
          cwd: installedPlugin,
          timeout: 10 * 60 * 1000,
          env: profileEnv,
          shell: process.platform === "win32",
        })
      } catch (error) {
        // 超时被杀 / 起不来：照样记一条失败并写结果，不让整轮「无报告」结束
        unit = {
          code: null,
          stdout: error?.stdout || "",
          stderr: [error?.stderr, `[runner] ${error?.message || error}`]
            .filter(Boolean)
            .join("\n"),
          error: `pnpm test 未正常结束：${error?.message || error}`,
        }
        log.error(`[unit] ${unit.error}`)
      }
      addUnit(results, unit)
      fs.writeFileSync(
        path.join(logsDir, "unit.log"),
        [unit.stdout, unit.stderr && `--- stderr ---\n${unit.stderr}`].filter(Boolean).join("\n"),
      )
      log.info(`[unit] exit=${unit.code}`)
    } else {
      log.info("[unit] package.json 没有 test 脚本，跳过")
    }

    context = createContext({
      peer,
      framework: { root: frameworkDir, port, logFile: path.join(logsDir, "bot.log") },
      redisPort,
      pluginDir: sourceDir,
      profile,
      log: {
        info: (...a) => log.info(...a),
        warn: (...a) => log.warn(...a),
        error: (...a) => log.error(...a),
      },
      env,
    })

    const files = discoverScenarios({ pluginDir: sourceDir, dirs: profile.e2e.dirs })
    log.info(`[e2e] 发现 ${files.length} 个场景`)
    for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
      const file = files[fileIndex]
      let scenario
      try {
        scenario = await loadScenario(file, { timeout: profile.e2e.timeouts.scenario })
      } catch (error) {
        // 单个场景文件坏掉不该让整轮没有结果：记它失败，继续跑其余场景
        const name = path.basename(file, ".e2e.mjs")
        const reason = `场景加载失败：${error?.message || error}`
        log.error(`[e2e] ${name} ${reason}`)
        addScenario(results, { name, status: "failed", error: reason })
        continue
      }
      const name = scenario.meta?.name || path.basename(file, ".e2e.mjs")
      const unsupportedOn = scenario.meta?.unsupportedOn || []
      if (unsupportedOn.includes(process.platform)) {
        log.warn(`[e2e] ${name} 在 ${process.platform} 声明不支持，记为 unsupported`)
        addScenario(results, {
          name,
          status: "unsupported",
          reason: `unsupportedOn: ${unsupportedOn.join(",")}`,
        })
        continue
      }
      const requires = [
        ...new Set([
          ...(profile.e2e.requiresSecrets || []),
          ...(scenario.meta?.requiresSecrets || []),
        ]),
      ]
      if (requires.length) {
        const missing = requires.filter(key => !process.env[key])
        if (missing.length) {
          log.warn(`[e2e] ${name} 需要凭据，矩阵中显式跳过：${missing.join(",")}`)
          addScenario(results, {
            name,
            status: "unsupported",
            reason: `requiresSecrets: ${missing.join(",")}`,
          })
          continue
        }
      }
      const entry = await runScenario({
        scenario,
        ctx: context,
        defaultTimeout: profile.e2e.timeouts.scenario,
      })
      addScenario(results, entry)
      log.info(`[e2e] ${entry.name}: ${entry.status} (${entry.ms}ms)`)
      if (entry.status === "failed") log.error(entry.error)
      if (entry.timedOut) {
        log.error("[e2e] 场景超时后环境不可信，停止执行后续场景")
        results.aborted = true
        for (const rest of files.slice(fileIndex + 1)) {
          addScenario(results, {
            name: path.basename(rest, ".e2e.mjs"),
            status: "skipped",
            reason: "前序场景超时，环境不可信，未执行",
          })
        }
        exitCode = 1
        await peer.close().catch(() => {})
        break
      }
    }

    // 死测试判定默认开启：全跳过 / 零场景都不能算通过；豁免只能写进 profile 或显式开关
    const dead = judgeDeadTest({
      scenarios: results.e2e,
      allowEmpty: profile.e2e.allowEmpty,
      allowAllUnsupported:
        profile.e2e.allowAllUnsupported || Boolean(args["allow-all-unsupported"]),
    })
    if (dead) {
      log.error(
        `[e2e] ${dead.error}（查找目录：${profile.e2e.dirs.join(", ")}；插件目录：${sourceDir}），判定为死测试` +
          "；确实没有场景时在 profile 写 e2e.allowEmpty / e2e.allowAllUnsupported",
      )
      results.e2e.push({ name: "__contract__", status: "failed", error: dead.error })
      exitCode = 1
    } else if (!results.e2e.length) {
      log.warn("[e2e] 未发现场景（profile.e2e.allowEmpty 已开启，按零场景通过）")
    }

    finalizeResults(results)
    writeResults(path.join(logsDir, "results.json"), results)
    log.info(`汇总：${JSON.stringify(results.summary)}`)
    if (results.summary.failed > 0 || results.unit.failed > 0) exitCode = 1
  } catch (error) {
    if (error instanceof ContractError) {
      exitCode = 3
      log.error(`契约错误：${error.message}`)
    } else if (error instanceof EnvironmentError) {
      exitCode = 2
      log.error(`环境错误：${error.message}`)
    } else if (["prepare", "install", "boot"].includes(stage)) {
      exitCode = 2
      log.error(`环境失败（${stage}）：${error?.stack || error}`)
    } else {
      exitCode = 1
      log.error(`运行失败：${error?.stack || error}`)
    }
  } finally {
    abortHandler = null
    await context?.cleanup().catch(() => {})
    await peer?.close().catch(() => {})
    await stopBot({
      child: bot?.child,
      stream: bot?.stream,
      port,
      log: message => log.info(String(message).trim()),
    }).catch(() => {})
    await stopRedis({ port: redisPort, child: redisChild }).catch(() => {})
    log.info(`耗时：${Date.now() - startedAt}ms`)
    if (!keep) {
      await new Promise(resolve => setTimeout(resolve, 300))
      removeWorkDir(workDir, { log: message => log.info(message) })
    } else {
      log.info(`保留工作目录：${workDir}`)
    }
    await log.close()
  }

  return exitCode
}

/** 数据维护模式：prepare → install → setup → teardown。不启动 bot / Redis，不跑测试。 */
async function runDataMaintenance() {
  const startedAt = Date.now()
  const pluginDir = path.resolve(args["plugin-dir"] || ".")
  if (!fs.existsSync(path.join(pluginDir, "package.json"))) {
    throw new ContractError(`插件目录缺少 package.json：${pluginDir}`)
  }
  const workDir = path.resolve(args["work-dir"] || path.join(os.tmpdir(), "yunzai-ci-data"))
  prepareWorkDir(workDir)
  const logsDir = path.join(workDir, "logs")
  fs.mkdirSync(logsDir, { recursive: true })
  const log = createLogger({ file: path.join(logsDir, "runner.log") })
  const keep = Boolean(args.keep) || process.env.CI_KEEP === "1"
  const timeoutMs = numberArg("timeout", 150) * 60 * 1000

  let exitCode = 0
  let stage = "contract"
  let results = null
  // 数据脚本可能跑很久，取消是正常操作：中断时先杀脚本进程树，再把结果落盘
  const controller = new AbortController()
  let flowDone
  const flowFinished = new Promise(resolve => {
    flowDone = resolve
  })
  abortHandler = () => {
    log.warn("[data] 收到中断信号，终止数据脚本")
    controller.abort()
    return flowFinished
  }

  try {
    const profile = await loadProfile({
      pluginDir,
      profilePath: args.profile || "ci/profile.mjs",
      explicit: Boolean(args.profile),
    })
    const sourceDir = path.join(pluginDir, profile.plugin.dir || ".")
    const pluginName = readPackageName(sourceDir)
    const script = resolveDataScript({ pluginDir: sourceDir, script: args.script })
    const dataPath = args["data-path"] ? assertDataPath(args["data-path"]).join("/") : null
    results = createDataResults({
      plugin: { name: pluginName, commit: process.env.GITHUB_SHA || null },
      script: script.relative,
    })
    results.data.path = dataPath
    log.info(`[data] 插件：${pluginDir}`)
    log.info(`[data] 脚本：${script.relative}`)

    stage = "prepare"
    const frameworkDir = args["framework-dir"]
      ? path.resolve(args["framework-dir"])
      : path.join(workDir, "framework")
    if (args["framework-dir"]) {
      if (!fs.existsSync(path.join(frameworkDir, "app.js"))) {
        throw new ContractError(`--framework-dir 不是框架目录：${frameworkDir}`)
      }
      log.info(`复用框架目录：${frameworkDir}`)
    } else {
      await cloneFramework({
        dir: frameworkDir,
        ref: args["framework-ref"] || profile.framework.ref || null,
        log: message => log.info(String(message).trim()),
      })
    }

        await cloneCompanions({
      companions: profile.companions,
      frameworkDir,
      log: message => log.info(String(message).trim()),
    })

    const installedPlugin = copyPlugin({
      source: sourceDir,
      frameworkDir,
      name: pluginDirName(profile.plugin.installDir || pluginName, { source: "插件包名" }),
    })
    log.info(`插件已复制到 ${installedPlugin}`)

    const vars = {
      APP_ROOT: frameworkDir,
      PLUGIN_ROOT: sourceDir,
      SELF_ID: profile.identity.selfId,
      MASTER_ID: profile.identity.masterId,
      WORK_DIR: workDir,
    }
    const profileEnv = resolveProfileEnv(profile.env, vars)
    sanitizeWorkspaceConfig(frameworkDir)
    appendBuiltDependencies(frameworkDir, profile.install.builtDependencies)
    const pluginConfig = writePluginConfig({ installedPlugin, profile, vars })
    if (pluginConfig) log.info(`插件配置已覆盖 ${pluginConfig.copied} 个文件 → ${pluginConfig.dir}`)

    stage = "install"
    if (args["skip-install"]) {
      log.info("[install] 跳过（--skip-install）")
    } else {
      await installDependencies({
        frameworkDir,
        log: message => log.info(String(message).trimEnd()),
      })
    }

    results.env = writeEnv({
      file: path.join(logsDir, "env.json"),
      extra: {
        framework: { commit: frameworkCommit(frameworkDir) },
        tools: {
          pnpm: pnpmVersion(),
          npmRegistry: process.env.CI_NPM_REGISTRY || null,
        },
        matrix: {
          node: process.version,
          os: process.platform,
          arch: process.arch,
          platforms: process.env.CI_PLATFORMS || "linux+windows",
          reduced: ["1", "true"].includes(process.env.CI_MATRIX_REDUCED),
          extended: ["1", "true"].includes(process.env.CI_MATRIX_EXTENDED),
          mode: "data",
        },
      },
    })

    stage = "script"
    log.info(`[data] 执行 ${script.relative}（cwd=${installedPlugin}）`)
    const started = Date.now()
    fs.appendFileSync(
      path.join(logsDir, "data.log"),
      `$ ${script.relative}\ncwd=${installedPlugin}\n`,
    )
    // 逐块落盘、不在内存里累积：脚本可能跑上小时，中途被杀也要留下日志
    const run = await runCommand(process.execPath, [script.relative], {
      cwd: installedPlugin,
      timeout: timeoutMs,
      capture: false,
      logFile: path.join(logsDir, "data.log"),
      env: {
        ...profileEnv,
        CI_INSTALLED_PLUGIN: installedPlugin,
        CI_PLUGIN_SOURCE: sourceDir,
        CI_WORK_DIR: workDir,
        CI_LOGS_DIR: logsDir,
      },
      log: chunk => process.stdout.write(chunk),
      signal: controller.signal,
    })
    const ms = Date.now() - started
    if (run.code === 0 && dataPath) {
      syncDataBack({
        installedPlugin,
        sourceDir,
        dataPath,
        log: message => log.info(String(message).trim()),
      })
      results.data.synced = true
    }
    finishDataResults(results, { code: run.code, ms })
    log.info(`[data] exit=${run.code} 耗时 ${ms}ms`)
    if (run.code !== 0 || results.script.timedOut) {
      exitCode = 1
      log.error("[data] 脚本未成功结束，本次不产出可保存的数据")
    }
  } catch (error) {
    exitCode = exitCodeOf(error, stage)
    log.error(`[data] 失败（${stage}）：${error?.stack || error}`)
    const timedOut = /超时/.test(String(error?.message || ""))
    if (results) {
      finishDataResults(results, {
        code: null,
        ms: 0,
        timedOut,
        interrupted: Boolean(error?.interrupted),
      })
    }
  } finally {
    abortHandler = null
    if (results) writeDataResults(path.join(logsDir, "data-results.json"), results)
    flowDone()
    log.info(`耗时：${Date.now() - startedAt}ms`)
    if (!keep) {
      await new Promise(resolve => setTimeout(resolve, 300))
      removeWorkDir(workDir, { log: message => log.info(message) })
    } else {
      log.info(`保留工作目录：${workDir}`)
    }
    await log.close()
  }

  return exitCode
}

async function main() {
  if (command === "run") return finish(await runTests())
  if (command === "data") return finish(await runDataMaintenance())
  throw new ContractError(`未知子命令：${command}（可用：run / data）`)
}

async function redisVersion(port) {
  const client = new RespClient({ port })
  try {
    await client.connect(3000)
    const info = await client.command("INFO", "server")
    const match = String(info).match(/redis_version:([^\r\n]+)/)
    return match?.[1] || null
  } catch {
    return null
  } finally {
    await client.close()
  }
}


main().catch(error => {
  // 契约 / 环境错误是给用户看的结论，不打整段堆栈；其余（代码 bug）保留堆栈
  if (error instanceof ContractError) console.error(`契约错误：${error.message}`)
  else if (error instanceof EnvironmentError) console.error(`环境错误：${error.message}`)
  else console.error(error)
  process.exit(exitCodeOf(error, "contract"))
})