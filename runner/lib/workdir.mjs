import fs from "node:fs"
import path from "node:path"
import { ContractError } from "./errors.mjs"

/** 工作目录标记：只有带这个标记的目录才由本工具创建，也只有它能被递归删除。 */
export const WORK_DIR_MARKER = ".yunzai-ci-work.json"

function markerFile(workDir) {
  return path.join(workDir, WORK_DIR_MARKER)
}

/**
 * 校验并标记工作目录。
 * 已存在、非空、又没有标记的目录一律拒绝：删除逻辑只认标记，
 * 否则 `--work-dir .` 这类笔误会把用户自己的目录（甚至 bot 根目录）整个删掉。
 */
export function prepareWorkDir(workDir) {
  const marker = markerFile(workDir)
  if (fs.existsSync(workDir)) {
    if (!fs.statSync(workDir).isDirectory()) {
      throw new ContractError(`--work-dir 不是目录：${workDir}`)
    }
    const entries = fs.readdirSync(workDir).filter(name => name !== WORK_DIR_MARKER)
    if (entries.length && !fs.existsSync(marker)) {
      throw new ContractError(
        `--work-dir 已存在且非空，也不是本工具创建的工作目录：${workDir}\n` +
          "换一个空目录（或先自行清理），避免误删已有文件",
      )
    }
  }
  fs.mkdirSync(workDir, { recursive: true })
  fs.writeFileSync(
    marker,
    JSON.stringify(
      { tool: "Yunzai-Plugin-CI", pid: process.pid, createdAt: new Date().toISOString() },
      null,
      2,
    ),
  )
  return workDir
}

/** 删除工作目录：没有标记就跳过，留给用户自己判断。 */
export function removeWorkDir(workDir, { log } = {}) {
  if (!fs.existsSync(markerFile(workDir))) {
    log?.(`工作目录没有标记，跳过删除：${workDir}`)
    return false
  }
  try {
    fs.rmSync(workDir, { recursive: true, force: true })
    return true
  } catch (error) {
    log?.(`删除工作目录失败：${workDir}（${error.message}）`)
    return false
  }
}
