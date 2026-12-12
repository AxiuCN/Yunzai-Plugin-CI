import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { resolveProfileEnv, writePluginConfig, pluginDirName, copyPlugin } from "../lib/framework.mjs"
import { ContractError, EnvironmentError } from "../lib/errors.mjs"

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
test("不安全的包名不能作为安装目录名", () => {
  for (const bad of ["..", ".", "", ".hidden", "...", "foo.", "CON", "con.txt", "LPT1"]) {
    assert.throws(() => pluginDirName(bad), ContractError, `${bad} 应该被拒绝`)
  }
  assert.equal(pluginDirName("meta-plugin"), "meta-plugin")
  assert.equal(pluginDirName("console"), "console")
  assert.equal(pluginDirName("com10"), "com10")
  assert.equal(pluginDirName("Axiu Plugin"), "Axiu__Plugin")
})

test("copyPlugin 遇到源目录与安装目录相同时保留原文件", t => {
  const frameworkDir = fs.mkdtempSync(path.join(os.tmpdir(), "yci-copy-"))
  t.after(() => fs.rmSync(frameworkDir, { recursive: true, force: true }))
  const source = path.join(frameworkDir, "plugins", "demo")
  fs.mkdirSync(source, { recursive: true })
  const file = path.join(source, "package.json")
  fs.writeFileSync(file, "{}")
  assert.throws(() => copyPlugin({ source, frameworkDir, name: "demo" }), EnvironmentError)
  assert.equal(fs.readFileSync(file, "utf8"), "{}")
})

test("copyPlugin 拒绝指到 plugins/ 之外的目录名", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yci-copy-"))
  const frameworkDir = path.join(root, "framework")
  const source = path.join(root, "source")
  fs.mkdirSync(path.join(frameworkDir, "plugins"), { recursive: true })
  fs.mkdirSync(source, { recursive: true })
  fs.writeFileSync(path.join(source, "package.json"), "{}")
  try {
    assert.throws(
      () => copyPlugin({ source, frameworkDir, name: ".." }),
      (error) => error instanceof ContractError && /插件目录名/.test(error.message),
    )
    // 框架目录与 plugins/ 都还在，说明没有删到别处
    assert.ok(fs.existsSync(path.join(frameworkDir, "plugins")))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
