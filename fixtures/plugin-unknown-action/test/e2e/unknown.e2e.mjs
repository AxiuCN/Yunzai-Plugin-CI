export const meta = { name: "未知动作" }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_unknown" })
  await peer.expectGroupReply({ group: "200000001", match: /unsupported action/ })
}
