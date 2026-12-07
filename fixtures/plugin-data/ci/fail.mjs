// 数据模式夹具：脚本失败必须以非 0 退出，调用方据此不保存缓存
console.error("[fixture] 故意的失败")
process.exit(1)
