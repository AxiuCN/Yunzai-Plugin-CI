import { spawn, spawnSync } from "node:child_process"
import net from "node:net"
import fs from "node:fs"
import path from "node:path"

function quote(value) {
  const str = String(value)
  if (str === "") return '""'
  return /[\s"]/.test(str) ? `"${str.replaceAll('"', '\\"')}"` : str
}

export function runCommand(command, args = [], options = {}) {
  const { cwd, env, timeout = 0, log } = options
  const useShell = process.platform === "win32"
  const shellCommand = `${quote(command)} ${args.map(quote).join(" ")}`
  const child = spawn(useShell ? shellCommand : command, useShell ? [] : args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    shell: useShell,
    // POSIX 下建独立进程组，超时才能连同 pnpm 拉起的子进程一起收掉
    detached: process.platform !== "win32",
  })
  let stdout = ""
  let stderr = ""
  child.stdout.on("data", chunk => {
    stdout += chunk
    log?.(chunk.toString())
  })
  child.stderr.on("data", chunk => {
    stderr += chunk
    log?.(chunk.toString())
  })
  return new Promise((resolve, reject) => {
    let timer
    let settled = false
    const finish = fn => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }
    if (timeout > 0) {
      timer = setTimeout(async () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const error = new Error(`命令超时：${command} ${args.join(" ")}`)
        try {
          await killTree(child)
          await waitExit(child, 5000)
        } finally {
          reject(error)
        }
      }, timeout)
    }
    child.once("error", error => finish(() => reject(error)))
    child.once("exit", code => finish(() => resolve({ code, stdout, stderr })))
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
  const pipe = chunk => {
    stream?.write(chunk)
    if (prefix) process.stdout.write(`[${prefix}] ${chunk}`)
  }
  child.stdout.on("data", pipe)
  child.stderr.on("data", pipe)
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
 * 结束子进程及其进程树。POSIX 下按进程组处理：即使主进程已退出，
 * 只要组内还有孙进程（Chrome 等），仍会补一次 SIGKILL。
 */
export async function killTree(child) {
  if (!child) return
  if (process.platform === "win32") {
    if (hasExited(child)) return
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" })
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
