import path from "node:path"
import { ContractError } from "./errors.mjs"
import { assertRealInside } from "./paths.mjs"

function assertRelative(name, value) {
  if (!value || typeof value !== "string") throw new ContractError(`${name} 不能为空`)
  // 控制字符（含换行）：会破坏 actions/cache 的 path 多行语义，也不该出现在路径里
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    throw new ContractError(`${name} 不能包含控制字符：${JSON.stringify(value)}`)
  }
  if (path.isAbsolute(value)) throw new ContractError(`${name} 必须是相对路径：${value}`)
  const parts = value.split(/[\\/]+/)
  if (parts.includes("..")) throw new ContractError(`${name} 不能包含 ..：${value}`)
}

function normalizeSegments(value) {
  return String(value)
    .split(/[\\/]+/)
    .filter(segment => segment && segment !== ".")
}

/**
 * 缓存路径的规范字符串（相对 workspace，用 / 分隔，去掉 "." 段）。
 *
 * GitHub Actions Cache 的 version 由「路径字符串原样」参与 sha256：
 * `plugin/./data` 与 `plugin/data` 是两个不同的缓存条目。保存与恢复必须逐字一致，
 * 所以这里统一产出唯一写法。
 */
export function dataCachePathString({ pluginDir, dataPath }) {
  assertRelative("plugin-dir", pluginDir)
  assertRelative("data-cache-path", dataPath)
  return ["plugin", ...normalizeSegments(pluginDir), ...normalizeSegments(dataPath)].join("/")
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
  // 插件目录里可能存在指向外部的符号链接：词法通过不代表真实位置也在 plugin/ 内，
  // 而这个路径会交给 actions/cache，恢复失败时还要 rm -rf
  assertRealInside({ root: base, target, label: "data-cache-path", raw: dataPath })
  return target
}
