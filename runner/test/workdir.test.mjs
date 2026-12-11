import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ContractError } from "../lib/errors.mjs"
import { prepareWorkDir, removeWorkDir, WORK_DIR_MARKER } from "../lib/workdir.mjs"

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "yci-workdir-"))
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
}

test("非空且无标记的目录被拒绝，且内容不受影响", () => {
  const dir = tempDir()
  try {
    fs.writeFileSync(path.join(dir, "IMPORTANT.txt"), "别删")
    fs.mkdirSync(path.join(dir, "sub"))
    fs.writeFileSync(path.join(dir, "sub", "data.txt"), "别删")
    assert.throws(() => prepareWorkDir(dir), ContractError)
    assert.throws(() => prepareWorkDir(dir), /已存在且非空/)
    assert.ok(fs.existsSync(path.join(dir, "IMPORTANT.txt")))
    assert.ok(fs.existsSync(path.join(dir, "sub", "data.txt")))
    assert.equal(fs.existsSync(path.join(dir, WORK_DIR_MARKER)), false)
  } finally {
    cleanup(dir)
  }
})

test("空目录会被标记，下次复用", () => {
  const dir = tempDir()
  try {
    fs.rmSync(dir, { recursive: true, force: true })
    prepareWorkDir(dir)
    assert.ok(fs.existsSync(path.join(dir, WORK_DIR_MARKER)))
    fs.mkdirSync(path.join(dir, "framework"))
    prepareWorkDir(dir)
  } finally {
    cleanup(dir)
  }
})

test("没有标记的目录不会被删除", () => {
  const dir = tempDir()
  try {
    fs.writeFileSync(path.join(dir, "keep.txt"), "x")
    assert.equal(removeWorkDir(dir), false)
    assert.ok(fs.existsSync(path.join(dir, "keep.txt")))
  } finally {
    cleanup(dir)
  }
})

test("带标记的目录才会被删除", () => {
  const dir = tempDir()
  try {
    fs.rmSync(dir, { recursive: true, force: true })
    prepareWorkDir(dir)
    fs.mkdirSync(path.join(dir, "logs"))
    assert.equal(removeWorkDir(dir), true)
    assert.equal(fs.existsSync(dir), false)
  } finally {
    cleanup(dir)
  }
})
