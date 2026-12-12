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
async function loadFrom(contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-profile-"))
  try {
    fs.mkdirSync(path.join(dir, "ci"), { recursive: true })
    fs.writeFileSync(path.join(dir, "ci/profile.mjs"), contents)
    return await loadProfile({ pluginDir: dir })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test("只有布尔值 true 才能豁免零场景或全部不支持", async () => {
  const profile = await loadFrom('export default { schema: 1, e2e: { allowEmpty: "false", allowAllUnsupported: "false" } }')
  assert.equal(profile.e2e.allowEmpty, false)
  assert.equal(profile.e2e.allowAllUnsupported, false)
  const allowed = await loadFrom("export default { schema: 1, e2e: { allowEmpty: true, allowAllUnsupported: true } }")
  assert.equal(allowed.e2e.allowEmpty, true)
  assert.equal(allowed.e2e.allowAllUnsupported, true)
})

test("e2e.dirs 必须是数组", async () => {
  await assert.rejects(
    loadFrom(`export default { schema: 1, e2e: { dirs: "test/e2e" } }`),
    (error) => error instanceof ContractError && /e2e\.dirs 必须是数组/.test(error.message),
  )
})

test("e2e.dirs 不接受绝对路径", async () => {
  await assert.rejects(
    loadFrom(`export default { schema: 1, e2e: { dirs: ["/abs"] } }`),
    (error) => error instanceof ContractError && /相对插件目录/.test(error.message),
  )
})

test("超时必须是正数", async () => {
  await assert.rejects(
    loadFrom(`export default { schema: 1, e2e: { timeouts: { scenario: -1 } } }`),
    (error) => error instanceof ContractError && /正数/.test(error.message),
  )
  await assert.rejects(
    loadFrom(`export default { schema: 1, e2e: { timeouts: { expect: "abc" } } }`),
    (error) => error instanceof ContractError && /正数/.test(error.message),
  )
})

test("plugin.dir 不能越出插件目录", async () => {
  await assert.rejects(
    loadFrom(`export default { schema: 1, plugin: { dir: "../outside" } }`),
    (error) => error instanceof ContractError && /plugin\.dir 越界/.test(error.message),
  )
  await assert.rejects(
    loadFrom(`export default { schema: 1, plugin: { dir: "/abs" } }`),
    (error) => error instanceof ContractError && /必须是相对路径/.test(error.message),
  )
})
