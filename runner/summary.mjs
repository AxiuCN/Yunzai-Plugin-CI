import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

function cell(value) {
  return String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ")
}

function countE2e(results, status) {
  return results.e2e.filter(item => item.status === status).length
}

/** 把 results.json 渲染成 Markdown：给 Step Summary 用，也让失败原因不用翻制品就能看。 */
export function renderSummary(results) {
  const unit = results.unit || {}
  const matrix = results.env?.matrix || {}
  const failed = results.summary?.failed || 0
  const lines = [
    "## Yunzai Plugin CI",
    "",
    failed > 0 ? "**结果：失败**" : "**结果：通过**",
    "",
    "| 项 | 值 |",
    "|---|---|",
    `| 插件 | ${cell(results.plugin?.name)}${results.plugin?.commit ? ` @ ${cell(String(results.plugin.commit).slice(0, 7))}` : ""} |`,
    `| 框架 commit | ${cell(String(results.env?.framework?.commit || "-").slice(0, 7))} |`,
    `| Harness commit | ${cell(String(results.env?.ci?.workflowSha || "-").slice(0, 7))} |`,
    `| 环境 | ${cell(results.env?.platform)} / ${cell(results.env?.node)} / Redis ${cell(results.env?.redis?.version || "-")} |`,
    `| 单测 | 失败 ${cell(unit.failed || 0)} / 跳过 ${cell(unit.skipped || 0)}${unit.error ? ` / 异常：${cell(unit.error)}` : ""} |`,
    `| e2e | 通过 ${countE2e(results, "passed")} / 失败 ${countE2e(results, "failed")} / 跳过 ${countE2e(results, "skipped")} / 不支持 ${countE2e(results, "unsupported")} |`,
  ]

  const failures = results.e2e.filter(item => item.status === "failed")
  if (failures.length) {
    lines.push("", "### 失败的场景", "")
    for (const item of failures) lines.push(`- \`${cell(item.name)}\`：${cell(item.error)}`)
  }

  const skipped = results.e2e.filter(item => item.status === "skipped" || item.status === "unsupported")
  if (skipped.length) {
    lines.push("", "### 跳过 / 不支持", "")
    for (const item of skipped) {
      lines.push(`- \`${cell(item.name)}\`（${cell(item.status)}）：${cell(item.reason || item.error)}`)
    }
  }

  if (unit.skipReasons?.length) {
    lines.push("", "### 单测跳过", "")
    for (const reason of unit.skipReasons) lines.push(`- ${cell(reason)}`)
  }

  return lines.join("\n") + "\n"
}

function main() {
  const argv = process.argv.slice(2)
  const index = argv.indexOf("--results")
  const file = index >= 0 ? argv[index + 1] : null
  let body
  if (!file || !fs.existsSync(file)) {
    body = [
      "## Yunzai Plugin CI",
      "",
      "**没有 results.json**：运行在环境准备阶段就失败了（退出码 2 之类），原因看 `runner.log`。",
      "",
    ].join("\n")
  } else {
    body = renderSummary(JSON.parse(fs.readFileSync(file, "utf8")))
  }
  const target = process.env.GITHUB_STEP_SUMMARY
  if (target) {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.appendFileSync(target, body)
  } else {
    process.stdout.write(body)
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invokedDirectly) main()
