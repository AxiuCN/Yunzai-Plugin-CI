import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { normalizeIdentity, loadProfile } from "../lib/profile.mjs"
import { ContractError } from "../lib/errors.mjs"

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
test("显式 --profile 指向不存在的文件按契约错误失败", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-profile-"))
  try {
    await assert.rejects(
      loadProfile({ pluginDir: dir, profilePath: "ci/nope.mjs", explicit: true }),
      (error) => {
        assert.ok(error instanceof ContractError)
        assert.match(error.message, /--profile 指向的文件不存在/)
        return true
      },
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("没有 profile 时用默认值，不报错", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-profile-"))
  try {
    const profile = await loadProfile({ pluginDir: dir })
    assert.equal(profile.schema, 1)
    assert.equal(profile.e2e.allowEmpty, false)
    assert.equal(profile.e2e.allowAllUnsupported, false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
test("没写 installDir 时为 null（默认按 package.json 的 name）", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-profile-"))
  try {
    const profile = await loadProfile({ pluginDir: dir })
    assert.equal(profile.plugin.installDir, null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("installDir 传路径分隔符按契约错误处理", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-profile-"))
  try {
    fs.mkdirSync(path.join(dir, "ci"), { recursive: true })
    fs.writeFileSync(
      path.join(dir, "ci/profile.mjs"),
      `export default { schema: 1, plugin: { installDir: "a/b" } }`
    )
    await assert.rejects(
      loadProfile({ pluginDir: dir }),
      (error) => error instanceof ContractError && /installDir/.test(error.message),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
