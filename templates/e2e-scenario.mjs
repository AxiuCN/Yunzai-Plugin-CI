// 消费者模板：<插件根>/test/e2e/<主题>.e2e.mjs
// 默认导出场景函数；runner 注入 ctx。

export const meta = {
  name: "帮助命令",
  // 平台不支持时显式列出；不要静默 return
  unsupportedOn: [],
  timeout: 30000,
}

export default async function ({ peer, redis, log }) {
  await peer.sendGroupMessage({
    group: "200000001",
    user: "10000003",
    text: "#帮助",
  })

  const reply = await peer.expectGroupReply({
    group: "200000001",
    match: /帮助/,
  })

  log.info("收到回复", reply.text)

  // 需要断言协议动作时：
  // await peer.expectAction("send_group_msg", p => p.group_id === 200000001)
}
