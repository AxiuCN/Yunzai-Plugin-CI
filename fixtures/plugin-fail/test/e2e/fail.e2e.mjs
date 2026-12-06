export const meta = { name: "必然失败", timeout: 15000 }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_ping" })
  await peer.expectGroupReply({ group: "200000001", match: /不会出现的回复/, timeout: 3000 })
}
