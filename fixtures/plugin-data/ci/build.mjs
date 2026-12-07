// 数据模式夹具：证明脚本按相对路径在「安装后的插件目录」执行，并能拿到 harness 注入的路径
import fs from "node:fs"

fs.mkdirSync("ci-out", { recursive: true })
fs.writeFileSync(
  "ci-out/marker.json",
  JSON.stringify(
    {
      cwd: process.cwd(),
      argv: process.argv.slice(2),
      env: {
        installed: process.env.CI_INSTALLED_PLUGIN || null,
        source: process.env.CI_PLUGIN_SOURCE || null,
        work: process.env.CI_WORK_DIR || null,
        logs: process.env.CI_LOGS_DIR || null,
      },
    },
    null,
    2,
  ),
)
console.log("[fixture] build ok")
