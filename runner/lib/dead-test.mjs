/**
 * 死测试判定：没有场景，或全部场景在当前平台都不支持，都说明这套用例没在验证任何东西，
 * 不能算通过（硬约束 1：不得以跳过换通过）。豁免必须通过 profile 或命令行显式开启。
 */
export function judgeDeadTest({ scenarios = [], allowEmpty = false, allowAllUnsupported = false } = {}) {
  if (!scenarios.length) {
    return allowEmpty ? null : { error: "未发现任何 e2e 场景" }
  }
  if (!allowAllUnsupported && scenarios.every(item => item.status === "unsupported")) {
    return { error: "全部场景都是 unsupported" }
  }
  return null
}
