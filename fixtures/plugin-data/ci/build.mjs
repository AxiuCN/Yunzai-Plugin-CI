// 数据模式夹具：证明脚本按相对路径在「安装后的插件目录」执行
import fs from "node:fs"

fs.mkdirSync("ci-out", { recursive: true })
fs.writeFileSync(
  "ci-out/marker.json",
  JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2) }, null, 2),
)
console.log("[fixture] build ok")
