import fs from "node:fs"
import path from "node:path"

export function createLogger({ file, echo = true } = {}) {
  if (file) fs.mkdirSync(path.dirname(file), { recursive: true })
  const stream = file ? fs.createWriteStream(file, { flags: "a" }) : null
  const write = (level, args) => {
    const line = `[${new Date().toISOString()}] [${level}] ${args
      .map(i => (typeof i === "string" ? i : JSON.stringify(i)))
      .join(" ")}`
    if (echo) console.log(line)
    stream?.write(line + "\n")
  }
  return {
    info: (...a) => write("info", a),
    warn: (...a) => write("warn", a),
    error: (...a) => write("error", a),
    debug: (...a) => write("debug", a),
    close: () => stream?.end(),
  }
}
