import test from "node:test"
import net from "node:net"
import assert from "node:assert/strict"
import { OneBotPeer } from "../peer/peer.mjs"
import { normalizeIdentity } from "../lib/profile.mjs"

function makePeer() {
  return new OneBotPeer({
    url: "ws://127.0.0.1:1/OneBotv11",
    identity: normalizeIdentity({}),
    log: () => {},
    expectTimeout: 1000,
  })
}

test("回复到达前调用 expect 也能匹配", async () => {
  const peer = makePeer()
  const promise = peer.expectGroupReply({ group: "200000001", match: /pong/ })
  peer.onOutboundMessage({
    message_id: 1,
    group_id: 200000001,
    message: [{ type: "text", data: { text: "pong" } }],
  })
  const message = await promise
  assert.equal(message.text, "pong")
})

test("回复先到、expect 后调用能命中缓存", async () => {
  const peer = makePeer()
  peer.onOutboundMessage({
    message_id: 1,
    group_id: 200000001,
    message: [{ type: "text", data: { text: "pong" } }],
  })
  const message = await peer.expectGroupReply({ group: "200000001", match: /pong/ })
  assert.equal(message.text, "pong")
})

test("sendNotice / sendRequest 生成事件", () => {
  const peer = makePeer()
  let sent
  peer.sendRaw = payload => {
    sent = payload
  }
  peer.sendNotice({ type: "group_recall", group_id: 200000001, user_id: 10000003, message_id: 1 })
  assert.equal(sent.post_type, "notice")
  assert.equal(sent.notice_type, "group_recall")
  peer.sendRequest({ type: "group", sub_type: "add", group_id: 200000001, user_id: 10000003 })
  assert.equal(sent.post_type, "request")
  assert.equal(sent.request_type, "group")
})

test("合并转发动作会记录 messages", () => {
  const peer = makePeer()
  const result = peer.handlers.send_group_forward_msg({
    group_id: 200000001,
    messages: [{ type: "node", data: { name: "测试", uin: "10000003", content: [] } }],
  })
  assert.ok(result.message_id)
  assert.equal(peer.messages[0].segments[0].type, "node")
})

test("public API：selfId / frames", () => {
  const peer = makePeer()
  assert.equal(peer.selfId, "10000001")
  peer.onOutboundMessage({
    message_id: 1,
    group_id: 200000001,
    message: [{ type: "text", data: { text: "pong" } }],
  })
  assert.equal(peer.frames().length, 1)
})

test("expectAction 能匹配已记录动作", async () => {
  const peer = makePeer()
  peer.actionLog.push({ action: "get_group_info", params: { group_id: 200000001 } })
  const action = await peer.expectAction("get_group_info", p => p.group_id === 200000001)
  assert.equal(action.action, "get_group_info")
})

test("连接失败会退避重试，窗口用完才报错", async t => {
  // 立即断开握手，避免系统拒绝连接的耗时占掉整个重试窗口。
  const server = net.createServer(socket => socket.destroy())
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  t.after(() => server.close())
  const logs = []
  const peer = new OneBotPeer({
    url: `ws://127.0.0.1:${server.address().port}/OneBotv11`,
    identity: normalizeIdentity({}),
    log: message => logs.push(String(message)),
    expectTimeout: 1000,
  })
  await assert.rejects(
    peer.connect({ timeout: 1000, retryWindow: 2500, retryInterval: 150 }),
    /peer 连接失败（\d+ 次/,
  )
  const attempts = logs.filter(line => line.includes("connect #")).length
  assert.ok(attempts >= 3, `应至少重试 3 次，实际 ${attempts} 次：${logs.join(" | ")}`)
})

test("并发两个等待者：一条消息只被领取一次，第二条等不到", async () => {
  const peer = makePeer()
  const first = peer.expectGroupReply({ group: "200000001", match: /成功/, timeout: 300 })
  const second = peer.expectGroupReply({ group: "200000001", match: /成功/, timeout: 300 })
  peer.onOutboundMessage({
    message_id: 1,
    group_id: 200000001,
    message: [{ type: "text", data: { text: "成功" } }],
  })
  const message = await first
  assert.equal(message.text, "成功")
  await assert.rejects(second, /等待群 200000001 回复超时/)
})

test("并发两个等待者：两条消息各领一条，不会重复命中", async () => {
  const peer = makePeer()
  const first = peer.expectGroupReply({ group: "200000001", match: /成功/ })
  const second = peer.expectGroupReply({ group: "200000001", match: /成功/ })
  for (const id of [1, 2]) {
    peer.onOutboundMessage({
      message_id: id,
      group_id: 200000001,
      message: [{ type: "text", data: { text: "成功" + id } }],
    })
  }
  const [a, b] = await Promise.all([first, second])
  assert.equal(a.message_id, 1)
  assert.equal(b.message_id, 2)
})

test("并发动作等待者：一个动作只被领取一次", async () => {
  const peer = makePeer()
  const first = peer.expectAction("get_group_info", () => true, 300)
  const second = peer.expectAction("get_group_info", () => true, 300)
  peer.actionLog.push({ action: "get_group_info", params: { group_id: 1 }, index: 0 })
  peer.dispatchActionWaiters()
  const action = await first
  assert.equal(action.params.group_id, 1)
  await assert.rejects(second, /等待动作 get_group_info 超时/)
})

test("close 会拒绝未完成的等待者并清理定时器", async () => {
  const peer = makePeer()
  const messageWaiter = peer.expectGroupReply({ group: "200000001", timeout: 5000 })
  const actionWaiter = peer.expectAction("get_group_info", () => true, 5000)
  assert.equal(peer.waiters.length, 1)
  assert.equal(peer.actionWaiters.length, 1)
  await peer.close()
  assert.equal(peer.waiters.length, 0)
  assert.equal(peer.actionWaiters.length, 0)
  await assert.rejects(messageWaiter, /peer 已关闭/)
  await assert.rejects(actionWaiter, /peer 已关闭/)
})
