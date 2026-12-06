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

export async function loadScenario(file) {
  let mod
  try {
    mod = await import(pathToFileURL(file).href + `?t=${Date.now()}`)
  } catch (error) {
    throw new ContractError(`加载场景失败：${file}\n${error?.stack || error}`)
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
  let timer
  try {
    await Promise.race([
      scenario.run(ctx),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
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
      ms: Date.now() - started,
      error: error?.message || String(error),
      stack: error?.stack,
    }
  } finally {
    clearTimeout(timer)
  }
}
