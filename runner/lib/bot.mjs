import fs from "node:fs"
import path from "node:path"
import { spawnLogged, waitExit, waitPort, killTree } from "./process.mjs"
import { EnvironmentError } from "./errors.mjs"

export async function startBot({ frameworkDir, port, logFile, log }) {
  const { child, stream } = spawnLogged(process.execPath, ["."], {
    cwd: frameworkDir,
    env: { TZ: "Asia/Shanghai" },
    logFile,
    prefix: "bot",
  })
  log?.(`[boot] bot pid=${child.pid}\n`)
  try {
    const exited = waitExit(child, 180000).then(code => {
      if (code !== null) throw new EnvironmentError(`框架启动即退出（code=${code}），见日志`)
    })
    await Promise.race([waitPort({ port, timeout: 180000 }), exited])
  } catch (error) {
    await killTree(child)
    throw new EnvironmentError(`框架端口未就绪：${error.message}`)
  }
  return { child, stream }
}

export async function stopBot({ child, stream, port, log }) {
  if (!child || child.exitCode !== null) {
    stream?.end()
    return
  }
  try {
    await fetch(`http://127.0.0.1:${port}/exit`, { signal: AbortSignal.timeout(3000) })
  } catch {}
  const code = await waitExit(child, 15000)
  if (code !== null) stream?.end()
  if (code === null) {
    log?.("[teardown] bot 未在 15s 内退出，强制结束\n")
    await killTree(child)
    await waitExit(child, 5000)
    stream?.end()
  }
}
