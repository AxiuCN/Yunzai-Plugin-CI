export const meta = { name: "Redis 读写" }

export default async function ({ peer, redis }) {
  await peer.sendGroupMessage({ group: "200000001", user: "10000003", text: "#ci_redis" })
  await peer.expectGroupReply({ group: "200000001", match: /^redis:ok$/ })
  const value = await redis.get("ci:smoke")
  if (value !== "ok") throw new Error(`Redis 值不符合预期：${value}`)
  await redis.del("ci:smoke")
}
