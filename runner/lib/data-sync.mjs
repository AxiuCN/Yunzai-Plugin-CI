import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"
import { assertInside, assertRealInside } from "./paths.mjs"

/**
 * 校验 --data-path：相对插件目录、不含 ..、不得为空。
 * @returns {string[]} 规范化后的路径段
 */
export function assertDataPath(value) {
  const raw = String(value ?? "").trim()
  if (!raw) throw new ContractError("--data-path 不能为空")
  if (path.isAbsolute(raw)) throw new ContractError(`--data-path 必须是相对路径：${raw}`)
  const segments = raw.split(/[\\/]+/).filter(segment => segment && segment !== ".")
  if (segments.includes("..")) throw new ContractError(`--data-path 不能包含 ..：${raw}`)
  if (!segments.length) throw new ContractError(`--data-path 无效：${raw}`)
  return segments
}


/**
 * 把脚本在安装副本里产出的数据目录同步回插件源目录。
 *
 * 为什么必须回写：GitHub Actions Cache 的 version 由路径字符串参与哈希，
 * 「存安装副本、恢复到 checkout」会生成两个不同 version，缓存永远命中不了。
 * 回写后保存与恢复都用 checkout 下的同一个路径。
 */
export function syncDataBack({ installedPlugin, sourceDir, dataPath, log }) {
  const segments = assertDataPath(dataPath)
  const root = path.resolve(installedPlugin)
  const from = path.resolve(root, ...segments)
  assertInside({ root, target: from, label: "安装副本数据目录", raw: dataPath })
  assertRealInside({ root, target: from, label: "安装副本数据目录", raw: dataPath })

  const destRoot = path.resolve(sourceDir)
  const to = path.resolve(destRoot, ...segments)
  assertInside({ root: destRoot, target: to, label: "插件源数据目录", raw: dataPath })
  assertRealInside({ root: destRoot, target: to, label: "插件源数据目录", raw: dataPath })

  if (!fs.existsSync(from)) {
    throw new ContractError(`脚本没有产出 --data-path 指定的目录：${from}`)
  }
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, { recursive: true })
  log?.(`[data] 回写数据：${from} → ${to}`)
  return { from, to, relative: segments.join("/") }
}