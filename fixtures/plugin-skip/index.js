export default class CiSkip extends plugin {
  constructor() {
    super({
      name: "CI 跳过夹具",
      dsc: "三平台全不支持，应判死测试",
      event: "message",
      priority: 1,
      rule: [{ reg: /^#ci_ping$/, fnc: "ping" }],
    })
  }

  async ping() {
    await this.reply("pong")
    return true
  }
}
