# CHANGELOG

## Unreleased

### 修复（未发布）

- **Self Test 平台排队自动重跑**：新增 `.github/workflows/auto-rerun.yml`、`runner/auto-rerun.mjs` 与 `runner/lib/queue-cancel.mjs`；只在首次 attempt 的失败全部是「cancelled + 0 step + 未分配 runner」时调 `rerun-failed-jobs` 一次，有真实失败或起过 runner 的取消都不动，attempt 2 不再触发
- 修复命令行 `--allow-all-unsupported=false` 和 `0` 仍允许全部场景跳过的问题。
- 可复用工作流向测试进程传入 `CI_FORK_PR`，供消费者识别跨仓库 PR。
- 仅在 profile 显式填写布尔值 `true` 时豁免零场景或全部不支持。OneBot 适配器冷启动时，默认连接重试窗口从 60 秒延长至 180 秒。
- 启动前拒绝重复或无效的端口，预检改为试绑，Redis 只监听本机。复制插件前检查源目录与安装目录是否相同，避免清空源文件。
- Windows 进程快照只序列化进程号和父进程号，避免输出过大导致残留子进程无法清理。无符号链接权限时用目录联接验证脚本路径越界。
- **数据缓存路径增加真实路径校验**：`plugin/` 里的符号链接不能把缓存路径带出目录（该路径会交给 `actions/cache`，恢复失败时还要 `rm -rf`）；与数据回写共用同一套 `assertRealInside`
- **Ubuntu 安装中文字体**：`fonts-noto-cjk` / `fonts-noto-color-emoji`，与文档一致；缺字体会让渲染类插件的图片中文变方块
- **companion 的 `submodules` 真正生效**：CLI 两处克隆都改走 `cloneCompanions`（此前声明支持但没传参）
- **`data-cache-key` / `data-cache-path` 必须成对**：只配一个时 `prepare` 直接失败，不再静默跳过缓存
- **`CI_NPM_REGISTRY` 生效**：作为 `pnpm install --registry` 传入，并记录到 `env.json` 的 `tools`
- **peer 事件更接近真实 OneBot**：`raw_message` 由消息段还原成 CQ 串（不再只有纯文本）；私聊 `sender.nickname` 取 `identity.friends`
- **日志收尾等落盘**：`log.close()` 返回 Promise，CLI 等它完成再退出，避免最后几行（汇总、teardown）丢失
- **场景模块加载也受超时约束**：顶层 await 卡住时按场景超时失败，不再挂到 Actions 总超时
- **profile 字段严格校验**：`e2e.dirs` 必须是相对路径数组、超时必须为正数、`plugin.dir` 不得越出插件目录
- **记录 pnpm 版本**：`env.json` 增加 `tools.pnpm`；补 pnpm store 缓存
- **data 模式支持中断**：Ctrl+C / SIGTERM 会终止数据脚本的进程树（原来只 `process.exit`，脚本会留在后台），`data-results.json` 仍写出并标记 `script.interrupted`，退出码 130/143；清理最长等 15 秒后硬退
- **data 模式的 `--profile` 与 `run` 对齐**：显式指定但文件不存在按契约错误（3）失败，不再静默回退默认 profile
- **启动超时不再被当成成功**：`startBot` 原先把 `waitExit` 超时返回的 `null` 当成正常兑现，框架活着但端口始终不监听时会继续跑单测/e2e；现在明确按环境错误（2）失败，并抽出 `bootTimeout` 便于测试
- **数据回写的符号链接越界**：`--data-path` 除词法路径外还检查「最近已存在祖先」的真实路径，`cache` 指向目录外时按契约错误拒绝，不再穿过链接删除外部数据
- **Redis 错误响应按 reject 语义**：`-ERR ...` 不再当返回值 resolve，与真实客户端一致
- **日志流按 stdio 关闭收尾**：`runCommand` 在 `exit` 后最多再等 2s 让管道排空（`close` 先到则立即结束，避免被常驻孙进程挂住），`stopBot` 等 `close` 再关流；写入前检查流是否已结束，避免 `ERR_STREAM_WRITE_AFTER_END`（未捕获异常）；`spawnLogged` 在 stdio 关闭前不再接受写入
- 插件目录名补 Windows 边界：拒绝以点结尾（`foo.` 与 `foo` 同目录，删目标会误伤）与保留设备名（`con`/`nul`/`com1` 等）
- **命令执行默认不经过 shell**：Windows 上也改为参数数组直传，`&` `|` `^` 不再被 `cmd.exe` 解释（分支名 `feature&fix` 曾被截成两条命令）；只有 `pnpm` 这类 `.cmd` 显式 `shell: true`
- **插件安装目录名做安全校验**：`package.json` 的 `name` 与 `plugin.installDir` 都必须是非 `.`/`..`/非空、不以点开头的单段名；此前包名写成 `..` 会让 `copyPlugin` 递归删掉框架目录
- `Drop partial data` 改用规范化路径（`datacache` 步骤的输出），不再拿原始输入拼接
- **Windows Redis 增加 sha256 校验**：期望值写死在 workflow，不匹配即失败（此前只记录不校验）
- **自测补齐覆盖**：新增 `port-conflict`（H1 的云端守卫）、`crash`、`unknown-action` 三个 job；`negative` 不再只比退出码，改为断言 `results.json` 的失败场景与原因，并扩到 Node 24/26 两代；`timeout-isolation` 扩到 Windows；所有 job 补 `timeout-minutes`
- **框架基线**：新增 `.github/framework-baseline.txt`，push/PR 的 smoke 跑「最近一次通过自测的 TRSS commit」，定时任务跑最新 main 抓上游漂移；基线人工更新
- 修 `env.json` 的 `redis.sha256` 带前导 `\` 的问题：Git Bash 的 `sha256sum` 对含反斜杠的 Windows 路径会转义整行输出；workflow 去掉转义，runner 侧再归一化为 64 位十六进制（长度不对记 `null`）
- profile 新增可选 `plugin.installDir`：装进 `plugins/` 的目录名可与 `package.json` 的 `name` 不同（默认仍取 name，行为不变）
- **profile 支持 `env` 与 `pluginConfig`**：`env` 注入 bot 与单测进程（支持 `${APP_ROOT}` / `${PLUGIN_ROOT}` / `${PORT}` / `${REDIS_PORT}` / `${SELF_ID}` / `${MASTER_ID}` / `${WORK_DIR}` 占位），`pluginConfig` 覆盖插件自己的 `config/`；`companions[].submodules` 支持拉子模块
- **clone / install 增加超时**：clone 与 submodule 5 分钟、`pnpm install` 15 分钟，超时按环境错误（2）报出并给出来源
- **companion 按 ref 决定检出形态**：分支/标签用 `--branch`（不再一律游离 HEAD），只有 commit SHA 才 detach
- **Redis 起不来立即失败**：可执行文件缺失时不再空等 30 秒（此前要等 `waitForRedis` 走完 30s 才报「未就绪」）；等待过程可取消
- **Ctrl+C / SIGTERM / SIGBREAK 走同一套 teardown**：不再留下 Redis 与 bot 进程
- peer 动作处理接住拒绝（连接关闭后再发会抛，Node 默认直接终止进程并跳过 teardown）；清理从未写入的 `pending` 死代码；`sendPrivateMessage` 不再发空文本段，两样都没给时直接报错
- `env.json.chrome` 在 Windows 改为读可执行文件的版本资源（此前恒为 `null`）
- `git clone` 加 `--quiet`，不再把进度行刷进 `runner.log`
- **Windows Redis 固定 tag**：`zkteco-home/redis-windows@8.12.0`（此前 `--depth 1` 直接跟个人仓库 HEAD）；`env.json` 的 `redis` 增加 `source` / `commit` / `sha256`，三平台都记来源
- **制品改为白名单上传**：只收 `results.json`、`env.json`、`runner.log`、`bot.log`、`unit.log`、`redis.log`、`peer-frames.jsonl`；PR（含 fork）保留 3 天、push 保留 7 天（此前一律 7 天、整个 `logs/` 打包）
- **新增 Step Summary**（`runner/summary.mjs` + workflow 步骤）：结论、失败原因、跳过原因直接写在运行页；没有 `results.json` 时说明「环境阶段就失败」
- `ctx.framework.url` 与 `ctx.log.error` 补实现（此前契约里有、代码里没有）
- 文档订正：结果路径（不读 `CI_RESULTS_PATH`）、`ctx.env` 结构、`ctx.log` 能力、`e2e.dirs`、死测试口径、macOS opt-in、第三方 action 清单、制品清单、`strict` 开关并不存在
- **死测试判定默认开启**：零个场景、或全部场景 `unsupported` 都判失败（退出码 1）并写进 `results.json`；豁免只能写 `e2e.allowEmpty` / `e2e.allowAllUnsupported` / `--allow-all-unsupported`（此前只有自测显式传 `--fail-on-all-unsupported` 才判，消费者 CI 里全跳过仍判绿）
- 显式 `--profile` 指向不存在的文件 → 契约错误（3），不再静默回退默认 profile；reusable workflow 的 `profile` 输入默认改为留空
- `other.yaml` 补写 `masterQQ`：只写 `master` 时，读主人列表的插件逻辑在 CI 里一直走「无主人」分支
- runner 进程与 `pnpm test` 子进程统一 `Asia/Shanghai`（调用方显式设 `TZ` 则尊重），修「e2e 与单测时区不一致」导致的红
- 单测超时/起不来时仍写 `results.json`（`unit.error` + `unit.failed`）与已产出的 `unit.log`；单个场景文件加载失败只记该场景 failed，其余继续跑
- 跳过统计识别 `⏭`、`# SKIP`、TAP `ok … # skip`，同一行只计一次
- Windows 进程树清理：父进程还活着时直接 `taskkill /T`（不再白做 PowerShell 快照）；快照超时从 10s 提到 30s，取不到时写日志而不是静默返回空——修 CI 上「孙进程未被清理」的偶发红
- **本地运行不再误伤同端口实例**：启动前对 bot 端口与 Redis 端口做「必须连不上」预检，占用即环境错误（2）；Redis 启动后校验 `INFO server` 的 `process_id` 与本次 spawn 的 pid 一致，不一致立即失败；`stopRedis` 只对自己起的、仍存活的进程发 `SHUTDOWN`
- CLI 默认端口改为 `25360` / `63790`（避开 TRSS 与 Redis 的生产默认 2536 / 6379）；云端 workflow 仍显式传 2536 / 6379
- **`--work-dir` 不再无条件删除**：已存在、非空且没有 `.yunzai-ci-work.json` 标记的目录一律按契约错误（3）拒绝；删除前校验标记，没有标记就跳过
- peer 连接改为退避重试：默认 60s 窗口内每 500ms 重连，覆盖「框架先监听 2536、后注册 OneBot 适配器」之间的窗口；窗口用完才判环境失败（此前首次连接失败即判死，Windows 上慢启动会误伤）

### 平台矩阵调整（未发布）

- **macOS 改为 opt-in**：默认矩阵 `ubuntu-latest` / `windows-latest` × Node 24/26 = 4 个 job；显式传 `macos-latest` 仍可跑，但排队与超时自担
- `runner/lib/platforms.mjs` 拆出 `DEFAULT_PLATFORMS` / `ALLOWED_PLATFORMS`；新增 `extended`（多跑默认之外）与 `reduced`（默认覆盖不全）两个正交标记
- `env.json` 的 `matrix` 新增 `extended`，与 `reduced` 并列
- `self-test.yml` 新增 `smoke-macos`（仅 schedule / workflow_dispatch），保证 opt-in 路径不被放坏
- 文档（AGENTS、README、架构、运行环境、契约、自测、待办、证据、排查、安全、版本、接入指南）同步默认两平台 + macOS 可选口径

### 审核修复（未发布）

- 插件 checkout 关闭 `persist-credentials`，避免被测代码读取持久化 Token
- POSIX 下 bot/Redis 子进程建独立进程组，`killTree` 可收掉 Chrome 等孙进程
- `stopBot` 接收并关闭日志流（原 `stream` 未定义，异常被 CLI 吞掉）
- 补齐 peer 公共 API：`sendNotice`、`sendRequest`、`actions()`、`frames()`、`selfId`
- `profile.e2e.requiresSecrets` 与场景级 `requiresSecrets` 合并消费
- `profile.tools` 至少校验 `ffmpeg` 存在性（暂不自动安装）
- 场景超时后 abort `ctx.signal`、停止后续场景，避免污染；`runCommand` 超时按进程树清理
- `killTree` 即使主进程已退出也补杀整个进程组；`waitExit` 识别信号退出
- 新增 `plugin-timeout` 夹具与 `timeout-isolation` 自测 job
- Windows 按 PPID 快照清理父进程退出后的子孙进程（best-effort）
- 新增三平台进程树清理单元测试
- peer 记录 `send_group_forward_msg` / `send_private_forward_msg` 的 messages，便于断言合并转发
- 新增 `unit.log`（pnpm test 完整输出），补契约中的 unit 统计口径、场景顺序、meta.fresh 限制说明
- reusable workflow 新增显式 `platforms` 输入（默认全平台，当时含 macOS）；缩减矩阵在 env/日志中标记 `reduced`
- peer 并发等待者改为「一条消息/动作只被领取一次」，条件重叠时不再重复命中同一条回复；补并发与 `close()` 清理测试
- harness 检出不再退回 `github.ref`（那是调用方 ref）；`env.json` 的 `ci.workflow_sha` 改为实际检出目录的 commit

### 安全加固（未发布）

- 移除 reusable workflow 的 `harness-ref` 输入：harness 检出只认 `job.workflow_sha`（被调用方自身 commit），调用方无法再指定任意 ref
- `prepare` 在 `job.workflow_sha` 为空时直接失败，不静默回落到默认分支
- 对应 CodeQL `actions/cache-poisoning/poisonable-step`

### 数据维护模式（未发布）

- 新增 `data` 子命令：prepare → install → setup → teardown，装完环境后执行插件自己的数据脚本；不启动 Redis/bot/peer，不跑 unit 与 e2e
- `--script` 校验为插件目录内的相对路径（拒绝绝对路径与 `..`）
- 产出 `logs/data-results.json`（`mode: "data"`），不产出 `results.json`，避免与 CI 结论混淆
- `env.json` 的 `matrix.mode` 标记 `data`
- 新增 `fixtures/plugin-data` 与自测 job `data-mode`；契约文档补第 9 节
- 脚本输出改为逐块写入 `logs/data.log`（`capture: false`，不在内存累积），超时/异常被杀也保留已产出部分
- `--script` 校验补符号链接：跟随链接后仍须在插件目录内；返回的绝对路径保持入参写法（macOS 上 `/var` 是 `/private/var` 的链接，直接返回解析结果会让路径对不上）
- data 模式注入 `CI_INSTALLED_PLUGIN` / `CI_PLUGIN_SOURCE` / `CI_WORK_DIR` / `CI_LOGS_DIR`
- `data` 模式新增 `--data-path`：脚本成功后把安装副本里的数据目录回写到插件源目录，供 workflow 保存缓存
- `templates/data-workflow.yml` 重写：恢复与保存都用 `plugin/<数据目录>`，靠 `--data-path` 回写形成闭环
- 修复缓存 version 不一致：Cache 的 version 由路径字符串参与哈希，`plugin/./x` 与 `plugin/x`、安装副本绝对路径与 checkout 相对路径都算不同条目；`validate-cache-path.mjs` 改为输出规范字符串，reusable workflow 用该输出做恢复路径

### 数据缓存与子模块（未发布）

- reusable workflow 新增 `submodules` 输入：检出插件时初始化 git 子模块（带数据引擎子模块的插件）
- reusable workflow 新增 `data-cache-key` / `data-cache-path` 输入：恢复插件数据缓存，精确 key、未命中不报错；恢复前校验路径必须位于插件目录内
- `env.json` 新增 `data.key`，仅在缓存命中时记录
- 文档补充子模块 / 数据缓存边界；公共侧不产生、不维护、不校验缓存内容


### v0.1

- 新增 `runner/`：prepare / install / boot / e2e / results / teardown
- 新增 OneBot v11 测试对端（peer）：握手、动作、事件注入、回复/动作断言、帧记录
- 新增 `.github/workflows/plugin-ci.yml`：ubuntu/windows/macos × Node 24/26
- 新增 `.github/workflows/self-test.yml`：smoke、negative、contract、environment、dead-test、unit
- 新增 fixtures：smoke / fail / skip / crash / bad-schema / unknown-action
- 新增 runner 单元测试（10 条）
- Windows 本地实测：官方 Node 24/26 + zkteco Redis 8.12，三场景通过
