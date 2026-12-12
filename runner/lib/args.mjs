// 极简参数解析：--key=value / --key value / --flag
export function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i]
    if (!item.startsWith("--")) {
      args._.push(item)
      continue
    }
    const body = item.slice(2)
    if (!body) continue
    const eq = body.indexOf("=")
    if (eq >= 0) {
      args[body.slice(0, eq)] = body.slice(eq + 1)
      continue
    }
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith("--")) {
      args[body] = next
      i++
    } else {
      args[body] = true
    }
  }
  const flag = "allow-all-unsupported"
  if (Object.hasOwn(args, flag)) {
    args[flag] = [true, "true", "1"].includes(args[flag])
  }
  return args
}
