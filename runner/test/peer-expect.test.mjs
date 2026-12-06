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

test("expectAction 能匹配已记录动作", async () => {
  const peer = makePeer()
  peer.actionLog.push({ action: "get_group_info", params: { group_id: 200000001 } })
  const action = await peer.expectAction("get_group_info", p => p.group_id === 200000001)
  assert.equal(action.action, "get_group_info")
})
