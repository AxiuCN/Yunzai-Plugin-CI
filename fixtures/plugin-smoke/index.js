export default class CiSmoke extends plugin {
  constructor() {
    super({
      name: "CI 冒烟",
      dsc: "Yunzai-Plugin-CI 自测夹具",
      event: "message",
      priority: 1,
      rule: [
        { reg: /^#ci_ping$/, fnc: "ping" },
        { reg: /^#ci_echo(?:\s+([\s\S]+))?$/, fnc: "echo" },
        { reg: /^#ci_redis$/, fnc: "redisTest" },
        { reg: /^#ci_group$/, fnc: "groupInfo" },
      ],
    })
  }

  async ping() {
    await this.reply("pong")
    return true
  }

  async echo() {
    const text = this.e.msg.replace(/^#ci_echo\s*/, "") || "empty"
    await this.reply(`echo:${text}`)
    return true
  }

  async redisTest() {
    await redis.set("ci:smoke", "ok")
    const value = await redis.get("ci:smoke")
    await this.reply(`redis:${value}`)
    return true
  }

  async groupInfo() {
    const info = await this.e.group.getInfo()
    await this.reply(`group:${info?.group_name || "unknown"}`)
    return true
  }
}
