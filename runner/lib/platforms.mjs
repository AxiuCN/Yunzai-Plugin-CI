import { ContractError } from "./errors.mjs"

/**
 * 默认矩阵：Linux + Windows。
 * macOS 仍允许显式选择（opt-in），但不进默认——它的排队与机型漂移成本
 * 不该由所有消费者承担；谁要跑谁自己传，并接受排队风险。
 */
export const DEFAULT_PLATFORMS = ["ubuntu-latest", "windows-latest"]
export const ALLOWED_PLATFORMS = [...DEFAULT_PLATFORMS, "macos-latest"]

const SHORT = {
  "ubuntu-latest": "linux",
  "windows-latest": "windows",
  "macos-latest": "macos",
}

/**
 * 解析 platforms 输入。
 * - 空 / "all" → 默认两平台
 * - JSON 数组字符串 → 只保留允许的 label，顺序固定
 * - `reduced` 表示「默认覆盖不全」（默认矩阵里有平台没跑），与是否多跑 macOS 无关
 * 不允许静默降级：非法输入直接抛 ContractError。
 */
export function parsePlatforms(input) {
  if (input === undefined || input === null || String(input).trim() === "" || input === "all") {
    return {
      platforms: [...DEFAULT_PLATFORMS],
      reduced: false,
      extended: false,
      label: "linux+windows",
    }
  }
  let parsed
  if (Array.isArray(input)) {
    parsed = input
  } else {
    try {
      parsed = JSON.parse(String(input))
    } catch {
      throw new ContractError(`platforms 必须是 JSON 数组，收到：${input}`)
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new ContractError("platforms 不能为空数组")
  }
  for (const value of parsed) {
    if (!ALLOWED_PLATFORMS.includes(value)) {
      throw new ContractError(
        `不支持的平台：${value}；允许：${ALLOWED_PLATFORMS.join("、")}`,
      )
    }
  }
  const platforms = ALLOWED_PLATFORMS.filter(item => parsed.includes(item))
  return {
    platforms,
    reduced: DEFAULT_PLATFORMS.some(item => !platforms.includes(item)),
    extended: platforms.some(item => !DEFAULT_PLATFORMS.includes(item)),
    label: platforms.map(item => SHORT[item]).join("+"),
  }
}
