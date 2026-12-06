export default {
  schema: 1,
  identity: {
    selfId: "10000001",
    masterId: "10000002",
    groups: [
      {
        id: "200000001",
        name: "CI 测试群",
        members: [
          { id: "10000002", nickname: "主人", role: "owner" },
          { id: "10000003", nickname: "测试用户", role: "member" },
        ],
      },
    ],
    friends: [{ id: "10000003", nickname: "测试用户" }],
  },
  e2e: { dirs: ["test/e2e"], timeouts: { scenario: 30000, expect: 10000 } },
}
