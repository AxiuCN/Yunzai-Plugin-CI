import { spawn, spawnSync } from "node:child_process"
import net from "node:net"
import fs from "node:fs"
import path from "node:path"
import { EnvironmentError } from "./errors.mjs"

/** 进程退出后最多再等这么久，收集仍留在管道里的输出（被子进程继承句柄时会用满）。 */
const STDIO_DRAIN_MS = 2000

/** 仅 `shell: true` 时使用：给参数加引号，避免空格与引号破坏命令行。 */
function quote(value) {
  const str = String(value)
  if (process.platform === "win32") return `"${str.replaceAll('"', '""')}"`
  return /[^\w@%+=:,./-]/.test(str) ? `'${str.replaceAll("'", "'\\''")}'` : str
}

/**
 * 执行命令。**默认不经过 shell**：Windows 上拼字符串执行会让 `&`、`|`、`^`、`<`、`>`
 * 被 cmd.exe 当成控制符（分支名 `feature&fix` 会被截成两条命令），参数改为数组直传则不存在这个问题。
 * 只有 `pnpm` 这类 `.cmd` 脚本需要 `shell: true`（Node 不允许直接 spawn .cmd）。
 */
export function runCommand(command, args = [], options = {}) {
  const { cwd, env, timeout = 0, log, logFile, capture = true, shell = false, signal } = options
  const useShell = Boolean(shell)
  const shellCommand = useShell ? `${quote(command)} ${args.map(quote).join(" ")}` : null
  const child = spawn(useShell ? shellCommand : command, useShell ? [] : args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    shell: useShell,
    // POSIX 下建独立进程组，超时才能连同 pnpm 拉起的子进程一起收掉
    detached: process.platform !== "win32",
  })
  // 长任务（data 模式默认 150 分钟）不能把输出全攒在内存里：
  // 传 logFile 时逐块落盘，capture=false 时不再累积，超时被杀也能留下已产出的日志。
  if (logFile) fs.mkdirSync(path.dirname(logFile), { recursive: true })
  const stream = logFile ? fs.createWriteStream(logFile, { flags: "a" }) : null
  let stdout = ""
  let stderr = ""
  // 进程 exit 之后仍可能有 data：此时写已 end 的流会抛 ERR_STREAM_WRITE_AFTER_END，
  // 而流上没有 error 监听 → 未捕获异常，直接把 runner 带崩。
  let streamEnded = false
  const handle = (chunk, sink) => {
    if (capture) sink(chunk)
    if (!streamEnded && stream) stream.write(chunk)
    log?.(chunk.toString())
  }
  child.stdout.on("data", chunk => handle(chunk, text => (stdout += text)))
  child.stderr.on("data", chunk => handle(chunk, text => (stderr += text)))
  return new Promise((resolve, reject) => {
    let timer
    let drainTimer
    let settled = false
    const closeStream = () =>
      new Promise(resolve => {
        if (!stream) return resolve()
        streamEnded = true
        stream.end(resolve)
      })
    const finish = async fn => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(drainTimer)
      await closeStream()
      fn()
    }
    if (timeout > 0) {
      timer = setTimeout(async () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        // 先杀干净、再等 stdio 排空，最后才取快照——否则被杀前最后一段输出会被截掉
        try {
          await killTree(child)
          await waitClose(child, 5000)
        } catch {}
        const error = new Error(`命令超时：${command} ${args.join(" ")}`)
        error.timedOut = true
        error.stdout = stdout
        error.stderr = stderr
        await closeStream()
        reject(error)
      }, timeout)
    }
    // 外部中断（Ctrl+C / SIGTERM）：先杀进程树，再把已产出的输出一起返回
    const abortCommand = async () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(drainTimer)
      const error = new Error(`命令被中断：${command} ${args.join(" ")}`)
      error.interrupted = true
      try {
        await killTree(child)
        await waitClose(child, 5000)
      } catch {}
      error.stdout = stdout
      error.stderr = stderr
      await closeStream()
      reject(error)
    }
    if (signal) {
      if (signal.aborted) abortCommand()
      else signal.addEventListener("abort", () => abortCommand(), { once: true })
    }
    child.once("error", error => finish(() => reject(error)))
    // exit 只表示进程终止，stdio 里可能还有数据；但也不能无限等 close——
    // 子进程拉起的孙进程（pm2、Chrome）可能一直占着管道，那会挂住整轮运行。
    // 折中：exit 之后最多再等 STDIO_DRAIN_MS 收尾，close 先到就立即结束。
    child.once("exit", code => {
      if (settled) return
      // 两个收尾触发点：close 先到就立即结束；否则最多等 STDIO_DRAIN_MS
      drainTimer = setTimeout(
        () => finish(() => resolve({ code, stdout, stderr })),
        STDIO_DRAIN_MS,
      )
      child.once("close", () => {
        clearTimeout(drainTimer)
        finish(() => resolve({ code, stdout, stderr }))
      })
    })
  })
}

export async function runOrThrow(command, args, options = {}) {
  const result = await runCommand(command, args, options)
  if (result.code !== 0) {
    throw new Error(
      `命令失败（${result.code}）：${command} ${args.join(" ")}\n${result.stderr || result.stdout}`,
    )
  }
  return result
}

export function spawnLogged(command, args, { cwd, env, logFile, prefix = "" }) {
  if (logFile) fs.mkdirSync(path.dirname(logFile), { recursive: true })
  const stream = logFile ? fs.createWriteStream(logFile, { flags: "a" }) : null
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    // POSIX 下建独立进程组，killTree 才能用 -pid 收掉 Chrome 等孙进程
    detached: process.platform !== "win32",
  })
  let ended = false
  const pipe = chunk => {
    if (!ended && stream) stream.write(chunk)
    if (prefix) process.stdout.write(`[${prefix}] ${chunk}`)
  }
  child.stdout.on("data", pipe)
  child.stderr.on("data", pipe)
  // stdio 全关之后才不会有新数据；在那之前调用方不能 end 日志流
  child.once("close", () => {
    ended = true
  })
  return { child, stream }
}

function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function groupAlive(pid) {
  try {
    process.kill(-pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * 等子进程的 stdio 关闭（`close` 事件）。`exit` 只代表进程终止，
 * 管道里可能还有没读完的输出——这时关日志流就会丢掉尾巴。
 */
export function waitClose(child, timeout = 15000) {
  if (!child) return Promise.resolve(null)
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), timeout)
    child.once("close", (code, signal) => {
      clearTimeout(timer)
      resolve(code ?? (signal ? 0 : null))
    })
  })
}

export function waitExit(child, timeout = 15000) {
  if (hasExited(child)) return Promise.resolve(child.exitCode ?? 0)
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), timeout)
    child.once("exit", (code, signal) => {
      clearTimeout(timer)
      resolve(code ?? (signal ? 0 : null))
    })
  })
}

/**
 * Windows：按 ParentProcessId 递归找子孙进程（父进程已退出也能找到，Windows 不改写 PPID）。
 * 首次调用要等 WMI 服务起来，CI 上实测 10s 量级，超时太短会静默拿到空列表。
 */
function captureWindowsDescendants(pid, { timeout = 30000 } = {}) {
  if (process.platform !== "win32") return []
  const script = [
    "$items = Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId",
    // CIM 对象自带大量元数据，直接序列化可能超出 spawnSync 的输出上限。
    "$items | Select-Object ProcessId,ParentProcessId | ConvertTo-Json -Compress",
  ].join("; ")
  const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    timeout,
    windowsHide: true,
  })
  if (result.status !== 0 || !result.stdout) return []
  let rows
  try {
    rows = JSON.parse(result.stdout)
  } catch {
    return []
  }
  if (!Array.isArray(rows)) rows = [rows]
  const children = new Map()
  for (const row of rows) {
    const parent = String(row.ParentProcessId)
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(String(row.ProcessId))
  }
  const output = []
  const queue = [String(pid)]
  while (queue.length) {
    const current = queue.shift()
    for (const childPid of children.get(current) || []) {
      output.push(childPid)
      queue.push(childPid)
    }
  }
  return output
}

function killWindowsPids(pids) {
  for (const pid of pids) {
    spawnSync("taskkill", ["/PID", String(pid), "/F"], { stdio: "ignore", windowsHide: true })
  }
}

/**
 * 结束子进程及其进程树。POSIX 下按进程组处理：即使主进程已退出，
 * 只要组内还有孙进程（Chrome 等），仍会补一次 SIGKILL。
 * Windows 没有进程组：父进程还活着时交给 `taskkill /T`（它自己遍历子进程，
 * 不必先做快照）；只有父进程已退出、PPID 快照才派得上用场。
 */
export async function killTree(child, { log } = {}) {
  if (!child) return
  if (process.platform === "win32") {
    if (!hasExited(child)) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      })
      return
    }
    const descendants = captureWindowsDescendants(child.pid)
    if (!descendants.length) log?.("[teardown] 未取到残留子进程快照（powershell 超时或查询失败）\n")
    killWindowsPids(descendants)
    return
  }

  const pid = child.pid
  try {
    process.kill(-pid, "SIGTERM")
  } catch {
    try {
      child.kill("SIGTERM")
    } catch {}
  }
  await delay(500)
  if (groupAlive(pid)) {
    try {
      process.kill(-pid, "SIGKILL")
    } catch {}
  }
  if (!hasExited(child)) {
    try {
      child.kill("SIGKILL")
    } catch {}
  }
}

export function waitPort({ port, host = "127.0.0.1", timeout = 120000 }) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host, port })
      socket.once("connect", () => {
        socket.destroy()
        resolve()
      })
      socket.once("error", () => {
        socket.destroy()
        if (Date.now() - started > timeout) {
          reject(new Error(`端口未在 ${timeout}ms 内监听：${host}:${port}`))
        } else {
          setTimeout(attempt, 500)
        }
      })
    }
    attempt()
  })
}

/** 端口是否已有服务在监听：连得上即视为占用。 */
export function isPortListening({ port, host = "127.0.0.1", timeout = 1000 }) {
  return new Promise(resolve => {
    const socket = net.connect({ host, port })
    let settled = false
    const done = occupied => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(occupied)
    }
    socket.setTimeout(timeout, () => done(false))
    socket.once("connect", () => done(true))
    socket.once("error", () => done(false))
  })
}

/**
 * 启动前预检：端口必须空闲。
 * 不预检的话，端口上已有的 Redis 会被「借用」跑完（还判绿），
 * 收尾时的 SHUTDOWN / `/exit` 关掉的是别人的实例。
 */
export async function assertPortFree({ port, host = "127.0.0.1", label, flag }) {
  // 试绑后立即释放，避免向已有服务发起连接。
  await new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once("error", error => {
      const reason = error.code === "EADDRINUSE" ? "已被占用" : `不可用（${error.code}）`
      reject(new EnvironmentError(`${label} 端口${reason}：${host}:${port}，请换一个 --${flag}`, error))
    })
    probe.listen(port, host, () => probe.close(resolve))
  })
}

export function copyDir(src, dest, { exclude = [] } = {}) {
  fs.cpSync(src, dest, {
    recursive: true,
    filter: source => {
      const rel = path.relative(src, source).split(path.sep).join("/")
      if (!rel) return true
      const first = rel.split("/")[0]
      return !exclude.includes(first) && !exclude.some(item => rel === item || rel.startsWith(item + "/"))
    },
  })
}
