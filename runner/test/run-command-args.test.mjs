import test from "node:test"
import assert from "node:assert/strict"
import { runCommand } from "../lib/process.mjs"

test("参数原样传给子进程：Windows 控制符与空格都不被解释", async () => {
  const args = ["feature&fix", "a|b", "c^d", "with space", 'quote"inside']
  const result = await runCommand(process.execPath, [
    "-e",
    "process.stdout.write(JSON.stringify(process.argv.slice(-5)))",
    ...args,
  ])
  assert.equal(result.code, 0)
  assert.deepEqual(JSON.parse(result.stdout), args)
})

test("带空格的路径参数不被拆开", async () => {
  const args = ["dir with space/file.txt"]
  const result = await runCommand(process.execPath, [
    "-e",
    "process.stdout.write(JSON.stringify(process.argv.slice(-1)))",
    ...args,
  ])
  assert.deepEqual(JSON.parse(result.stdout), args)
})
