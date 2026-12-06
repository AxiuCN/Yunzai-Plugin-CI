# CHANGELOG

## Unreleased

### v0.1

- 新增 `runner/`：prepare / install / boot / e2e / results / teardown
- 新增 OneBot v11 测试对端（peer）：握手、动作、事件注入、回复/动作断言、帧记录
- 新增 `.github/workflows/plugin-ci.yml`：ubuntu/windows/macos × Node 24/26
- 新增 `.github/workflows/self-test.yml`：smoke、negative、contract、environment、dead-test、unit
- 新增 fixtures：smoke / fail / skip / crash / bad-schema / unknown-action
- 新增 runner 单元测试（10 条）
- Windows 本地实测：官方 Node 24/26 + zkteco Redis 8.12，三场景通过
- GitHub 云端 Self Test run #1 全绿：六组合 × Node 24/26，各 3/3 场景通过
- 版本引用改为 `@main`；runner 用 `-latest`；Node 只写 major；工具能 latest 就 latest
- 文档体系：AGENTS + docs/（架构、契约、运行环境、安全、版本、接入、排查、自测、待办、证据）
