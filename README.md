# Yunzai-Plugin-CI

为 AxiuCN 旗下 [TRSS-Yunzai](https://github.com/TimeRainStarSky/Yunzai) 插件提供统一的真实环境 CI：
真实框架、真实 OneBot v11 协议交互、Linux + Windows × Node 24/26 四组合。

## 现状

**v0.1**：`runner/`、OneBot v11 peer、四组合 reusable workflow、self-test 与 fixtures 已落地；
多个插件已接入。macOS 改为 opt-in：默认不跑，需要时显式选择。

## 它能做什么

- 插件仓库只加一个 `uses:` 的 workflow、一个 `ci/profile.mjs` 和若干 `test/e2e/*.e2e.mjs`
- 公共侧负责：安装 TRSS-Yunzai、启 Redis、起 bot、连 OneBot v11、注入消息、捕获回复、收集日志、清理环境
- 插件侧负责：业务场景、测试数据、断言

覆盖矩阵：

| | Node 24 | Node 26 |
|---|---|---|
| ubuntu-latest | ✅ | ✅ |
| windows-latest | ✅ | ✅ |

macOS 不在默认矩阵里：需要时在 `with.platforms` 显式加上 `macos-latest`，并接受排队与超时风险。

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
