export default class CiFail extends plugin {
  constructor() {
    super({
      name: "CI 失败夹具",
      dsc: "必须被自测判定为失败",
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
