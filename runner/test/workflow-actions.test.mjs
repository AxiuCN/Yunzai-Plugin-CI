import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

// 第一方 action 的可用 major。写错（比如给 actions/cache 写 v7）会在云端
// "Set up job" 阶段直接失败，四个 smoke job 一起红——这里离线先挡一道。
const KNOWN_MAJORS = {
  "actions/checkout": 7,
  "actions/setup-node": 7,
  "actions/upload-artifact": 7,
  "actions/cache": 6,
  "actions/cache/restore": 6,
  "actions/cache/save": 6,
}

const workflows = path.resolve(".github/workflows")

test("workflow 里的 action 引用都是已知 major", () => {
  const files = fs.readdirSync(workflows).filter(name => name.endsWith(".yml"))
  assert.ok(files.length > 0, "没找到 workflow")
  for (const file of files) {
    const text = fs.readFileSync(path.join(workflows, file), "utf8")
    for (const match of text.matchAll(/uses:\s*(\S+)/g)) {
      const ref = match[1].replaceAll("'", "").replaceAll('"', "")
      if (ref.startsWith("./")) continue
      const parsed = ref.match(/^([\w.-]+\/[\w./-]+)@v(\d+)$/)
      assert.ok(parsed, `${file}: 无法解析的 action 引用 ${ref}`)
      const [, action, major] = parsed
      assert.ok(action in KNOWN_MAJORS, `${file}: 未登记的 action ${action}`)
      assert.equal(
        Number(major),
        KNOWN_MAJORS[action],
        `${file}: ${action} 的 major 应为 v${KNOWN_MAJORS[action]}，实际 v${major}`
      )
    }
  }
})

test("复用的本地 workflow 文件存在", () => {
  const text = fs.readFileSync(path.join(workflows, "self-test.yml"), "utf8")
  for (const match of text.matchAll(/uses:\s*(\.\/[^\s]+)/g)) {
    const target = path.resolve(match[1])
    assert.ok(fs.existsSync(target), `缺少被复用的 workflow：${match[1]}`)
  }
})
