import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"

/**
 * 校验 data 模式的 --script。
 * 约束：相对路径、不含 ..、真实路径（跟随符号链接后）必须落在插件源目录内、必须存在。
 * 返回的 absolute 保持调用方传入的写法（macOS 的 /var 会被解析成 /private/var，
 * 直接返回解析结果会让调用方拿到与入参不同的路径）。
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
  // 词法路径在目录内，但脚本本身可能是指向外部的符号链接
  const realBase = fs.realpathSync(base)
  const real = fs.realpathSync(absolute)
  if (real !== realBase && !real.startsWith(realBase + path.sep)) {
    throw new ContractError(`--script 通过符号链接越界：${raw} → ${real}`)
  }
  return { relative: raw, absolute }
}
