import test from "node:test"
import assert from "node:assert/strict"
import { normalizeMessage, textOf } from "../peer/segments.mjs"

test("字符串消息转成 text 段", () => {
  assert.deepEqual(normalizeMessage("hi"), [{ type: "text", data: { text: "hi" } }])
})

test("数组消息保持顺序并补 data", () => {
  const message = normalizeMessage([
    { type: "at", data: { qq: "1" } },
    { type: "text", data: { text: "hi" } },
  ])
  assert.equal(message.length, 2)
  assert.equal(textOf(message), "hi")
})

test("非文本段不进入 textOf", () => {
  assert.equal(textOf([{ type: "image", data: { file: "x" } }]), "")
})
