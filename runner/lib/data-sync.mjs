import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"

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

function inside(root, target, label, raw) {
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new ContractError(`${label} 越界：${raw}`)
  }
}

/**
 * 词法检查之外再解析真实路径：插件目录里的符号链接可能把目标指到外面，
 * 后续的 rmSync / cpSync 会沿着链接操作到目录外。
 * 目标本身可能还不存在，所以取「最近的已存在祖先」的 realpath 再拼回去。
 */
function realInside(root, target, label, raw) {
  const realRoot = fs.realpathSync(root)
  let existing = target
  const rest = []
  while (!fs.existsSync(existing)) {
    rest.unshift(path.basename(existing))
    const parent = path.dirname(existing)
    if (parent === existing) break
    existing = parent
  }
  const resolved = path.join(fs.realpathSync(existing), ...rest)
  inside(realRoot, resolved, label, raw)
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
  inside(root, from, "安装副本数据目录", dataPath)
  realInside(root, from, "安装副本数据目录", dataPath)

  const destRoot = path.resolve(sourceDir)
  const to = path.resolve(destRoot, ...segments)
  inside(destRoot, to, "插件源数据目录", dataPath)
  realInside(destRoot, to, "插件源数据目录", dataPath)

  if (!fs.existsSync(from)) {
    throw new ContractError(`脚本没有产出 --data-path 指定的目录：${from}`)
  }
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, { recursive: true })
  log?.(`[data] 回写数据：${from} → ${to}`)
  return { from, to, relative: segments.join("/") }
}
