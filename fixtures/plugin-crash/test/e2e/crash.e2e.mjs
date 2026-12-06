export const meta = { name: "进程崩溃" }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_crash" })
  await peer.expectGroupReply({ group: "200000001", match: /pong/, timeout: 5000 })
}
