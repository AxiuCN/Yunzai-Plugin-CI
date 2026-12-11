import test from "node:test"
import assert from "node:assert/strict"
import { OneBotPeer } from "../peer/peer.mjs"
import { normalizeIdentity } from "../lib/profile.mjs"

function makePeer(raw = {}) {
  const identity = normalizeIdentity({
    friends: [{ id: "10000003", nickname: "测试好友" }],
    ...raw,
  })
  const peer = new OneBotPeer({ url: "ws://127.0.0.1:1", identity, log: () => {} })
  const events = []
  peer.sendEvent = event => events.push(event)
  return { peer, events }
}

test("私聊事件的 sender 用好友昵称，而不是退回号码", () => {
  const { peer, events } = makePeer()
  peer.sendPrivateMessage({ user: "10000003", text: "你好" })
  assert.equal(events[0].sender.nickname, "测试好友")
  assert.equal(events[0].sender.user_id, 10000003)
})

test("群消息的 raw_message 是 CQ 串，与 message 段一致", () => {
  const { peer, events } = makePeer()
  peer.sendGroupMessage({ group: "200000001", user: "10000002", text: "#帮助", atBot: true })
  assert.equal(events[0].raw_message, "[CQ:at,qq=10000001]#帮助")
})

test("带段的消息 raw_message 反映全部消息段", () => {
  const { peer, events } = makePeer()
  peer.sendGroupMessage({
    group: "200000001",
    user: "10000002",
    text: "",
    segments: [{ type: "image", data: { file: "a.png", url: "https://x/a.png" } }],
  })
  assert.equal(events[0].raw_message, "[CQ:image,file=a.png,url=https://x/a.png]")
})
