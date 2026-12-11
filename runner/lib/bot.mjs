import fs from "node:fs"
import path from "node:path"
import { spawnLogged, waitExit, waitClose, waitPort, killTree } from "./process.mjs"
import { EnvironmentError } from "./errors.mjs"

export async function startBot({ frameworkDir, port, logFile, log, env = {} }) {
  const { child, stream } = spawnLogged(process.execPath, ["."], {
    cwd: frameworkDir,
    env: { TZ: "Asia/Shanghai", ...env },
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
  if (!child) {
    stream?.end()
    return
  }
  if (child.exitCode === null && child.signalCode === null) {
    try {
      await fetch(`http://127.0.0.1:${port}/exit`, { signal: AbortSignal.timeout(3000) })
    } catch {}
    const code = await waitExit(child, 15000)
    if (code === null) log?.("[teardown] bot 未在 15s 内退出，强制结束\n")
  }
  // 即使主进程已退出，也要清理它留下的进程树（Chrome/Worker 等）
  await killTree(child, { log })
  // 等 stdio 排空再关流：崩溃现场的最后几行往往就在 exit 之后到达的缓冲里
  await waitClose(child, 5000)
  await waitExit(child, 5000)
  stream?.end()
}
