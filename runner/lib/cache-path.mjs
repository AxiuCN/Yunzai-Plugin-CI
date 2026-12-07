import path from "node:path"
import { ContractError } from "./errors.mjs"

function assertRelative(name, value) {
  if (!value || typeof value !== "string") throw new ContractError(`${name} 不能为空`)
  if (path.isAbsolute(value)) throw new ContractError(`${name} 必须是相对路径：${value}`)
  const parts = value.split(/[\\/]+/)
  if (parts.includes("..")) throw new ContractError(`${name} 不能包含 ..：${value}`)
}

/**
 * 计算并校验数据缓存路径，必须落在 <workspace>/plugin 内。
 */
export function resolveDataCachePath({ workspace, pluginDir, dataPath }) {
  assertRelative("plugin-dir", pluginDir)
  assertRelative("data-cache-path", dataPath)
  const pluginRoot = path.resolve(workspace, "plugin", pluginDir)
  const base = path.resolve(workspace, "plugin")
  if (pluginRoot !== base && !pluginRoot.startsWith(base + path.sep)) {
    throw new ContractError(`plugin-dir 越界：${pluginDir}`)
  }
  const target = path.resolve(pluginRoot, dataPath)
  if (!target.startsWith(pluginRoot + path.sep)) {
    throw new ContractError(`data-cache-path 越界：${dataPath}`)
  }
  return target
}
