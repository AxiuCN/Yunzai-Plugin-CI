// 消费者模板：<插件根>/ci/profile.mjs
// 全部字段可省略；省略时使用公共侧默认值。schema 固定为 1。
export default {
  schema: 1,

  // 插件源码目录（相对仓库根）
  plugin: { dir: "." },

  // 需要一起装进 plugins/ 的伴生插件；ref 默认 main/最新，复现时才固定
  companions: [
    // { repo: "https://github.com/AxiuCN/genshin", ref: "v1.0.0", dir: "genshin" },
  ],

  // null = 跟框架 main 最新；需要二分时填具体 commit
  framework: { ref: null },

  // 覆盖框架 config/config/*.yaml 的目录；支持 ${SELF_ID} 等占位符
  config: "ci/framework-config",

  // 插件依赖中需要跑构建脚本的包
  install: {
    builtDependencies: [],
  },

  // 需要的外部工具：ffmpeg 等
  tools: [],

  // 合成测试身份；禁止真实 QQ 号
  identity: {
    selfId: "10000001",
    masterId: "10000002",
    groups: [
      {
        id: "200000001",
        name: "CI 测试群",
        members: [{ id: "10000003", nickname: "测试用户", role: "member" }],
      },
    ],
    friends: [{ id: "10000004", nickname: "测试好友" }],
  },

  // 暴露给 ctx.fixtures 的目录（不自动复制）
  fixtures: ["ci/fixtures"],

  e2e: {
    dirs: ["test/e2e"],
    // 非空 → 该场景只在 live workflow 跑，矩阵里显式记为「需凭据」
    requiresSecrets: [],
    timeouts: { scenario: 60000, expect: 10000 },
  },
}
