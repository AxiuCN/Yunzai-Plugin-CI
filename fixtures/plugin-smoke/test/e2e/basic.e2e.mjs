export const meta = { name: "基础命令" }

export default async function ({ peer }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_ping" })
  await peer.expectGroupReply({ group: "200000001", match: /^pong$/ })

  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_echo 你好" })
  await peer.expectGroupReply({ group: "200000001", match: /^echo:你好$/ })
}
