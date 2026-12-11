import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"

/** 词法越界检查：target 必须等于 root 或位于其下。 */
export function assertInside({ root, target, label, raw }) {
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new ContractError(`${label} 越界：${raw}`)
  }
}

/**
 * 真实路径越界检查：解析符号链接后再判一次。
 * 目标可能还不存在，所以取「最近的已存在祖先」的 realpath 再拼回剩余段——
 * 只对最终目标 realpath 是不够的，祖先目录本身可能就是链接。
 */
export function assertRealInside({ root, target, label, raw }) {
  if (!fs.existsSync(root)) return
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
  assertInside({ root: realRoot, target: resolved, label, raw })
}
