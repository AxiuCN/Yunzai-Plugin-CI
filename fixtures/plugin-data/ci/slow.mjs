// 数据模式夹具：长时间运行的脚本，用来验证「中断时脚本进程被清理、结果正常落盘」
import fs from "node:fs"

// 写下标记，测试侧据此确认脚本已经跑起来（而不是还在 clone 框架）
fs.writeFileSync("slow.started", String(process.pid))
console.log("[fixture] slow start", process.pid)

setInterval(() => {}, 1000)
