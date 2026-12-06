import { ContractError } from "./errors.mjs"

export const ALL_PLATFORMS = ["ubuntu-latest", "windows-latest", "macos-latest"]

const SHORT = {
  "ubuntu-latest": "linux",
  "windows-latest": "windows",
  "macos-latest": "macos",
}

/**
 * 解析 platforms 输入。
 * - 空 / "all" → 全平台
 * - JSON 数组字符串 → 只保留允许的 label，顺序固定为 linux/windows/macos
 * 不允许静默降级：非法输入直接抛 ContractError。
 */
export function parsePlatforms(input) {
  if (input === undefined || input === null || String(input).trim() === "" || input === "all") {
    return { platforms: [...ALL_PLATFORMS], reduced: false, label: "linux+windows+macos" }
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
    if (!ALL_PLATFORMS.includes(value)) {
      throw new ContractError(
        `不支持的平台：${value}；允许：${ALL_PLATFORMS.join("、")}`,
      )
    }
  }
  const platforms = ALL_PLATFORMS.filter(item => parsed.includes(item))
  return {
    platforms,
    reduced: platforms.length < ALL_PLATFORMS.length,
    label: platforms.map(item => SHORT[item]).join("+"),
  }
}
