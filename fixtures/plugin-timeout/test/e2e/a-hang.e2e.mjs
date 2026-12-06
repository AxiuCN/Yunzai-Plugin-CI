export const meta = { name: "挂起", timeout: 1000 }

export default function () {
  // 故意永不 resolve，验证 CLI 超时后停止整次运行
  return new Promise(() => {})
}
