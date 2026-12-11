import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { cloneCompanions, installArgs } from "../lib/framework.mjs"
import { ContractError } from "../lib/errors.mjs"

test("companion 的 submodules 会传给 cloneRepo", async () => {
  const calls = []
  await cloneCompanions({
    companions: [
      { repo: "https://x/a.git", dir: "a", submodules: true },
      { repo: "https://x/b.git", dir: "b" },
      { repo: "https://x/c.git", dir: "c", ref: "dev", submodules: false },
    ],
    frameworkDir: "/work",
    clone: async options => calls.push(options),
  })
  assert.deepEqual(
    calls.map(call => [call.dir, call.submodules, call.ref ?? null]),
    [
      [path.join("/work", "plugins", "a"), true, null],
      [path.join("/work", "plugins", "b"), false, null],
      [path.join("/work", "plugins", "c"), false, "dev"],
    ],
  )
})

test("companion 缺少 repo 或 dir 时报契约错误", async () => {
  await assert.rejects(
    cloneCompanions({ companions: [{ repo: "https://x/a.git" }], frameworkDir: "/w", clone: async () => {} }),
    ContractError,
  )
})

test("安装参数按需带 registry", () => {
  assert.deepEqual(installArgs({}), ["install", "--no-frozen-lockfile", "--reporter=append-only"])
  assert.ok(installArgs({ registry: "https://registry.npmjs.org" }).includes(
    "--registry=https://registry.npmjs.org",
  ))
})
