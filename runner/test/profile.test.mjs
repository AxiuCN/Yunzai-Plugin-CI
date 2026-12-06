import test from "node:test"
import assert from "node:assert/strict"
import { normalizeIdentity } from "../lib/profile.mjs"

test("默认身份可用", () => {
  const identity = normalizeIdentity({})
  assert.equal(identity.selfId, "10000001")
  assert.equal(identity.groups.length, 1)
  assert.equal(identity.groups[0].members[0].role, "owner")
})

test("自定义身份会补齐成员角色", () => {
  const identity = normalizeIdentity({
    selfId: "1",
    masterId: "2",
    groups: [{ id: "3", name: "g", members: [{ id: "4" }] }],
    friends: [{ id: "4" }],
  })
  assert.equal(identity.groups[0].members[0].role, "member")
})

test("非法 ID 抛契约错误", () => {
  assert.throws(() => normalizeIdentity({ selfId: "abc" }), /selfId/)
})
