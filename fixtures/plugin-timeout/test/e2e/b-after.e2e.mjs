export const meta = { name: "不应执行" }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_ping" })
  await peer.expectGroupReply({ group: "200000001", match: /pong/ })
}
