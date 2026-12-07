import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"

/**
 * 校验 data 模式的 --script。
 * 约束：相对路径、不含 ..、必须落在插件源目录内、必须存在。
 * @returns {{ relative: string, absolute: string }}
 */
export function resolveDataScript({ pluginDir, script }) {
  const raw = String(script ?? "").trim()
  if (!raw) throw new ContractError("data 模式需要 --script <相对插件目录的脚本>")
  if (path.isAbsolute(raw)) throw new ContractError(`--script 必须是相对路径：${raw}`)
  const segments = raw.split(/[\\/]+/)
  if (segments.includes("..")) throw new ContractError(`--script 不能包含 ..：${raw}`)

  const base = path.resolve(pluginDir)
  const absolute = path.resolve(base, raw)
  if (absolute !== base && !absolute.startsWith(base + path.sep)) {
    throw new ContractError(`--script 越界：${raw}`)
  }
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new ContractError(`--script 不存在：${raw}`)
  }
  return { relative: raw, absolute }
}
