import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { resolveProfileEnv, writePluginConfig } from "../lib/framework.mjs"
import { ContractError } from "../lib/errors.mjs"

const vars = {
  APP_ROOT: "/work/framework",
  PLUGIN_ROOT: "/work/plugin",
  PORT: "25360",
}

test("profile.env 替换占位符", () => {
  const env = resolveProfileEnv(
    { CONFIG: "${PLUGIN_ROOT}/ci/config.ci.yaml", TZ: "Asia/Shanghai" },
    vars,
  )
  assert.deepEqual(env, {
    CONFIG: "/work/plugin/ci/config.ci.yaml",
    TZ: "Asia/Shanghai",
  })
})

test("未知占位符按契约错误报出来", () => {
  assert.throws(
    () => resolveProfileEnv({ X: "${NOPE}" }, vars),
    (error) => error instanceof ContractError && /NOPE/.test(error.message),
  )
})

test("没有 env 时返回空对象", () => {
  assert.deepEqual(resolveProfileEnv(undefined, vars), {})
})

test("pluginConfig 复制 yaml 并替换占位符", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yci-plugin-config-"))
  const pluginDir = path.join(root, "plugin")
  const installed = path.join(root, "installed")
  fs.mkdirSync(path.join(pluginDir, "ci/config"), { recursive: true })
  fs.mkdirSync(installed, { recursive: true })
  fs.writeFileSync(
    path.join(pluginDir, "ci/config/config.yaml"),
    "root: ${APP_ROOT}\nignored: true\n",
  )
  try {
    const result = writePluginConfig({
      installedPlugin: installed,
      profile: { pluginDir, pluginConfig: "ci/config" },
      vars,
    })
    assert.equal(result.copied, 1)
    assert.equal(
      fs.readFileSync(path.join(installed, "config/config.yaml"), "utf8"),
      "root: /work/framework\nignored: true\n",
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("pluginConfig 没配置时什么都不做", () => {
  assert.equal(writePluginConfig({ installedPlugin: "/nowhere", profile: {}, vars }), null)
})
