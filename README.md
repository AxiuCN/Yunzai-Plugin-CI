# Yunzai-Plugin-CI

为 AxiuCN 旗下 [TRSS-Yunzai](https://github.com/TimeRainStarSky/Yunzai) 插件提供统一的真实环境 CI：
真实框架、真实 OneBot v11 协议交互、三平台 × Node 24/26 六组合。

## 现状

**v0.1**：`runner/`、OneBot v11 peer、六组合 reusable workflow、self-test 与 fixtures 已落地；
GitHub 云端 Self Test run #1 全绿（六组合 × Node 24/26，各 3/3 场景通过）。下一步接入试点插件。

## 它能做什么

- 插件仓库只加一个 `uses:` 的 workflow、一个 `ci/profile.mjs` 和若干 `test/e2e/*.e2e.mjs`
- 公共侧负责：安装 TRSS-Yunzai、启 Redis、起 bot、连 OneBot v11、注入消息、捕获回复、收集日志、清理环境
- 插件侧负责：业务场景、测试数据、断言

覆盖矩阵：

| | Node 24 | Node 26 |
|---|---|---|
| ubuntu-latest | ✅ | ✅ |
| windows-latest | ✅ | ✅ |
| macos-latest | ✅ | ✅ |

Push 与 Pull Request 都跑完整矩阵，不设「廉价验证」档。

## 消费者怎么接

见 [`docs/接入指南.md`](docs/接入指南.md)。最小 workflow：

```yaml
name: CI
on: [push, pull_request]
permissions:
  contents: read
jobs:
  ci:
    uses: AxiuCN/Yunzai-Plugin-CI/.github/workflows/plugin-ci.yml@main
```

## 文档

从 [`AGENTS.md`](AGENTS.md) 的文档索引进入。核心几册：

- [架构](docs/架构.md) · [契约](docs/契约.md) · [运行环境](docs/运行环境.md)
- [安全](docs/安全.md) · [版本与演进](docs/版本与演进.md) · [排查](docs/排查.md)

## 安全

- 默认矩阵不声明任何 Secrets；fork PR 在结构上拿不到凭据
- 需要真实凭据的测试拆到独立 live workflow，走 environment 审批
- 不用 self-hosted runner，不用 `pull_request_target`

## 许可

GPL-3.0（见 [LICENSE](LICENSE)）。
