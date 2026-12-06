import test from "node:test"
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
