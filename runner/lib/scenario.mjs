import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { ContractError, TestFailure } from "./errors.mjs"

export function discoverScenarios({ pluginDir, dirs }) {
  const files = []
  for (const dir of dirs) {
    const absolute = path.isAbsolute(dir) ? dir : path.join(pluginDir, dir)
    if (!fs.existsSync(absolute)) continue
    for (const name of fs.readdirSync(absolute).sort()) {
      if (name.endsWith(".e2e.mjs")) files.push(path.join(absolute, name))
    }
  }
  return files
}

/**
 * 加载场景模块。模块顶层 await 卡住时 import 永不返回，
 * 所以这里也要限时——否则一个坏场景能把整个 job 挂到 Actions 总超时。
 */
export async function loadScenario(file, { timeout = 60000 } = {}) {
  let mod
  let timer
  try {
    mod = await Promise.race([
      import(pathToFileURL(file).href + `?t=${Date.now()}`),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new TestFailure(`场景模块加载超时（${timeout}ms）：${file}`)),
          timeout,
        )
      }),
    ])
  } catch (error) {
    if (error instanceof TestFailure) throw error
    throw new ContractError(`加载场景失败：${file}\n${error?.stack || error}`)
  } finally {
    clearTimeout(timer)
  }
  if (typeof mod.default !== "function") {
    throw new ContractError(`场景必须默认导出函数：${file}`)
  }
  return { file, meta: mod.meta || {}, run: mod.default }
}

export async function runScenario({ scenario, ctx, defaultTimeout = 60000 }) {
  const meta = scenario.meta || {}
  const name = meta.name || path.basename(scenario.file, ".e2e.mjs")
  const timeout = Number(meta.timeout || defaultTimeout)
  const started = Date.now()
  const controller = new AbortController()
  const scenarioCtx = { ...ctx, signal: controller.signal }
  let timer
  let timedOut = false
  // 超时无法强制取消任意 JS：这里只做协作式 abort；调用方必须把超时视为
  // 环境污染，停止后续场景，而不是继续跑。
  const running = Promise.resolve().then(() => scenario.run(scenarioCtx))
  running.catch(() => {})
  try {
    await Promise.race([
      running,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true
          controller.abort(
            new TestFailure(`场景超时（${timeout}ms）：${name}`),
          )
          reject(
            new TestFailure(
              `场景超时（${timeout}ms）：${name}\n${ctx.peer?.frameTail?.() || ""}`,
            ),
          )
        }, timeout)
      }),
    ])
    return { name, status: "passed", ms: Date.now() - started }
  } catch (error) {
    return {
      name,
      status: "failed",
      timedOut,
      ms: Date.now() - started,
      error: error?.message || String(error),
      stack: error?.stack,
    }
  } finally {
    clearTimeout(timer)
  }
}
