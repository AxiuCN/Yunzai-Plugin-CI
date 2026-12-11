import fs from "node:fs"
import path from "node:path"
import { spawnLogged, waitExit, waitClose, waitPort, killTree } from "./process.mjs"
import { EnvironmentError } from "./errors.mjs"

export async function startBot({
  frameworkDir,
  port,
  logFile,
  log,
  env = {},
  bootTimeout = 180000,
}) {
  const { child, stream } = spawnLogged(process.execPath, ["."], {
    cwd: frameworkDir,
    env: { TZ: "Asia/Shanghai", ...env },
    logFile,
    prefix: "bot",
  })
  log?.(`[boot] bot pid=${child.pid}\n`)
  try {
    // 「进程退出」与「到点还活着但端口没起来」都是启动失败。
    // waitExit 超时返回 null；若把它当成正常兑现，race 会在端口未就绪时就判定成功。
    const exited = waitExit(child, bootTimeout).then(code => {
      throw new EnvironmentError(
        code === null
          ? `框架在 ${Math.round(bootTimeout / 1000)}s 内仍存活，但端口 ${port} 始终未监听（看 bot.log）`
          : `框架启动即退出（code=${code}），见日志`,
      )
    })
    // 启动成功后进程会在 teardown 时退出，这条拒绝不再有意义，显式吞掉
    exited.catch(() => {})
    await Promise.race([waitPort({ port, timeout: bootTimeout }), exited])
  } catch (error) {
    await killTree(child)
    // 已经是环境错误就别再套一层，保留具体原因
    throw error instanceof EnvironmentError
      ? error
      : new EnvironmentError(`框架端口未就绪：${error.message}`)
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
