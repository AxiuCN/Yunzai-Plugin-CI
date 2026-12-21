# AGENTS.md

本文件是 **Yunzai-Plugin-CI** 的项目级指令：说明项目是什么、文档在哪、改代码前必须守什么。
技术方案不写在这里，写在 `docs/` 各册；本文件只做索引与约束。

## 一、项目概况

**是什么**：为 AxiuCN 旗下 Yunzai 插件提供统一 CI 能力的**独立公共基础设施仓库**（<https://github.com/AxiuCN/Yunzai-Plugin-CI>，公开）。

**不是什么**：

1. **不是插件**。它虽然放在 `app/plugins/` 下，但不得被 Yunzai 插件加载器当成插件加载——仓库根目录**不得出现 `index.js` 或任何 `.js`**，实现一律放子目录、用 `.mjs`。加载器只认顶层 `index.js` 与顶层 `.js`，不递归（见 `app/lib/plugins/loader.js`）。
2. **不是某个插件的附庸**。公共侧不出现任何具体插件的仓库名、命令、数据结构、断言。
3. **不是「让测试变绿」的工具**。目标是验证插件在真实框架、真实协议、真实两平台（Linux、Windows）下的兼容性。
4. **不是凭据仓库**。不存放真实账号、Cookie、Stoken、第三方密钥。

**消费者**：Axiu-Plugin、LinkFlow-Plugin、ProfileImg-Plugin、MCSM-Plugin、Atlas-Plugin 等。接入方式见 [`docs/接入指南.md`](docs/接入指南.md)。

**当前阶段**：v0.1 已落地并在 GitHub 云端跑通，已有多个插件接入。平台矩阵默认 Linux + Windows × Node 24/26；macOS 为 opt-in。下一步：稳定四组合、按需扩展数据缓存与 live 测试。

**运行形态**：公共仓库提供 Reusable Workflow；消费者仓库只保留一行 `uses:`、`ci/profile.mjs`、`test/e2e/*.e2e.mjs`。

## 二、快速参考

| 事项 | 结论 |
|------|------|
| 框架 | 真实 TRSS-Yunzai，默认跟 `main` 最新，运行时记录 commit |
| Node | 24、26 两条 major 线，各跟最新小版本（`check-latest: true`）；不写死补丁号；不覆盖 22 |
| 工具 | 能 latest 就 latest：pnpm / Redis / Chrome 均取最新 |
| 平台矩阵 | 默认 ubuntu-latest、windows-latest × Node 24/26 = 4 个 job；macOS 为 opt-in（显式传 `platforms` 才跑，自担排队），`env.json` 记 `reduced` / `extended` |
| 矩阵缩减 | 仅 `platforms` 输入可显式缩减；`env.json` 标记 `reduced`（默认覆盖不全）/ `extended`（多跑 macOS） |
| 子模块 / 数据缓存 | 可选输入 `submodules`、`data-cache-key`、`data-cache-path`；缓存缺失不失败，插件自行跳过 |
| 数据维护跑法 | `node runner/cli.mjs data --script <相对路径>`：装环境后跑插件自己的数据脚本，不启动 bot、不跑测试，产出 `data-results.json`；不接 reusable workflow |
| 协议 | 真实 OneBot v11（WebSocket），公共侧提供测试对端（peer），不模拟框架侧。peer 默认在 180 秒内重试连接 |
| 运行隔离 | 机器人和 Redis 使用不同空闲端口，Redis 仅绑定 `127.0.0.1`。使用独立框架副本，避免覆盖插件源目录 |
| 场景豁免 | `e2e.allowEmpty` 与 `e2e.allowAllUnsupported` 仅接受布尔值 `true` 开启。命令行 `--allow-all-unsupported` 仅在裸开关或值为 `true`、`1` 时开启 |
| 外部 PR | 工作流通过 `CI_FORK_PR` 标记跨仓库 PR，测试数据可用性由消费者自行检查 |
| Redis | Linux：apt；Windows：与官方安装器同源的 `zkteco-home/redis-windows` |
| Windows 运行时 | 官方 Node win-x64 + `zkteco-home/redis-windows`（与 [Yunzai-Windows-Installer](https://github.com/TimeRainStarSky/Yunzai-Windows-Installer) 同源；v1 不装 MSYS2） |
| Actions | 第一方 action 用 `@v7` major（按用户要求） |
| 平台排队自动重跑 | `.github/workflows/auto-rerun.yml`：只在 `Self Test` 首次 attempt 失败、且所有非成功 job 都是排队取消（`cancelled` + 0 step + 未分配 runner）时自动 `rerun-failed-jobs` 一次；其他失败不动，不会循环 |
| 消费者引用 | Reusable Workflow 用 `@main`（最新），**不写 commit SHA / tag**；更新只改公共仓库一次。**不打 tag、不开分支保护**（用户决定），推上去即生效 |
| Secrets | 默认矩阵零 secrets；live 测试拆独立 workflow + environment 审批 |
| 本地一键跑 | **不提供**（按用户要求） |

## 三、文档索引（按需阅读，别一次全读）

| 想了解 / 要改的东西 | 先读 |
|---|---|
| 组件、数据流、生命周期、为什么自建 peer | [`docs/架构.md`](docs/架构.md) |
| `ci/profile.mjs`、e2e 场景 API、结果格式、跳过规则 | [`docs/契约.md`](docs/契约.md) |
| 两平台怎么装、版本怎么取、Windows 安装器细节 | [`docs/运行环境.md`](docs/运行环境.md) |
| fork PR、secrets、制品、runner 信任边界 | [`docs/安全.md`](docs/安全.md) |
| 版本锚定、action 版本、废弃流程 | [`docs/版本与演进.md`](docs/版本与演进.md) |
| 插件仓库怎么接、试点怎么协作 | [`docs/接入指南.md`](docs/接入指南.md) |
| 失败怎么查、日志在哪 | [`docs/排查.md`](docs/排查.md) |
| 公共仓库怎么自测、插件测试怎么分层 | [`docs/自测.md`](docs/自测.md) |
| 阶段计划、待决项、已知风险 | [`docs/待办与规划.md`](docs/待办与规划.md) |
| 每条判断的证据与等级 | [`docs/调查证据.md`](docs/调查证据.md) |

## 四、约定

1. **中文** — 注释、日志、文档、提交摘要一律简体中文。
2. **ESM** — 全部 `import`/`export`，`.mjs`；不引入构建步骤，`runner/` 零运行时依赖。
3. **文档与代码同批** — 契约、环境、安全边界变更时，同一批更新 `docs/` 对应册与 `AGENTS.md` 快速参考。
4. **证据分级** — 结论标「读码 / 文档 / 推断 / 未验证」，写清出处（文件路径、行号、命令输出）。没跑过就不能说跑过。
5. **不扩大范围** — 契约与环境类改动先给方案再动手；试点插件的业务断言由插件开发会话负责，本仓库不改插件业务代码。
6. **临时文件** — 产物只写系统临时目录或 `test/.test-tmp/`（gitignore）；不得写运行实例目录与真实 bot 数据。
7. **不执行 git 操作** — 提交由用户完成；助手只提供摘要。

## 五、硬约束（改前必读）

**正确性**

1. **不得以跳过换通过** — 任何平台不得静默跳过重要测试；跳过必须可见、可统计。e2e 场景默认不允许跳过，确实不支持必须写 `unsupportedOn`。
2. **默认四组合；变更必须显式** — `platforms` 是唯一入口，缩减与加 macOS 都必须由消费者 workflow 显式传入；`env.json` 记录实际平台并标记 `reduced` / `extended`，不得再提供其他隐式开关。缩减只作为用户明确授权的例外（如闭源插件预算），并建议配周级/发布前全矩阵。
3. **环境必须真实** — 框架、插件加载、OneBot v11 协议交互必须是真的；只能替换 QQ 客户端这个外部不可控服务。
4. **结论可复现** — 同 commit、同环境应得一致结果；浮动版本必须记录实际版本（`env.json`）。

**安全**

5. **敏感数据不进仓库、不进日志、不进制品** — 真实账号、Cookie、Stoken、令牌一律不写入被提交文件；制品上传前清洗。
6. **fork PR 拿不到 Secrets** — 结构上隔离，不用 `pull_request_target`，不用 self-hosted runner。
7. **基础 CI 不依赖真实凭据** — 需要凭据的测试只在 live workflow 跑。

**边界**

8. **公共侧与插件侧职责分清** — 公共侧只提供环境与交互能力，不承载业务断言与数据。
9. **公共 CI 变更必须可追溯** — 消费者统一用 `@main`（用户决定：能 latest 就 latest，避免逐个改 CI）；每次运行记录 `workflow_ref` 与实际解析到的 commit；变更写 CHANGELOG，破坏性变更单独通知。不提供 tag / 稳定通道，推坏靠修复或回滚。

    > 发布通道由用户决定：`main` 直推、无 tag、无分支保护。self-test 在 push 后跑，属「事后告警」而非「事前门禁」，红了必须当场修或回滚。
10. **失败留证据、跑完必清理** — 日志/制品可获取；进程、端口、临时目录必须回收。

**仓库自身**

11. 根目录不得有 `index.js` / `.js`；假插件放 `fixtures/` 子目录。
12. 不得修改 Yunzai 框架或加载器来让本仓库不被扫描。
13. 不得把 `.dsh/`（含 onebots 克隆）提交入库。

## 六、交付前自查

1. 每条关键结论都标了证据等级与出处；未验证部分如实列出
2. 四组合是否完整覆盖，有没有「另一平台同理」含混带过
3. 是否存在隐性「跳过 / 容忍失败 / 只跑部分」
4. 敏感数据暴露面是否闭合（仓库、日志、PR、缓存、制品）
5. 消费者升级会不会被静默影响
6. 公共侧与插件侧边界是否写清
7. 失败能否凭日志定位；跑完是否自动清理
8. 是否混入了业务耦合、实施步骤当结论、虚构验证
