export const meta = { name: "群信息协议动作" }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_group" })
  await peer.expectGroupReply({ group: "200000001", match: /^group:CI 测试群$/ })
  await peer.expectAction("get_group_info", params => String(params.group_id) === "200000001")
}
