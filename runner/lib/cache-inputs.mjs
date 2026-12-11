import { ContractError } from "./errors.mjs"

/**
 * data-cache-key 与 data-cache-path 必须成对：只配一个时 workflow 会「静默跳过」缓存，
 * 使用者以为接上了、实际从没恢复过数据。这种不完整配置按契约错误处理。
 */
export function validateCacheInputs({ key, path }) {
  const hasKey = Boolean(String(key ?? "").trim())
  const hasPath = Boolean(String(path ?? "").trim())
  if (hasKey && !hasPath) {
    throw new ContractError("data-cache-key 已设置但 data-cache-path 为空：两项必须同时配置或同时留空")
  }
  if (!hasKey && hasPath) {
    throw new ContractError("data-cache-path 已设置但 data-cache-key 为空：两项必须同时配置或同时留空")
  }
  return { enabled: hasKey && hasPath }
}
