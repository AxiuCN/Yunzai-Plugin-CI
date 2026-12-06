export default class CiUnknownAction extends plugin {
  constructor() {
    super({
      name: "CI 未知动作夹具",
      dsc: "调用 peer 未实现的动作",
      event: "message",
      priority: 1,
      rule: [{ reg: /^#ci_unknown$/, fnc: "unknown" }],
    })
  }

  async unknown() {
    const error = await this.e.bot.sendApi("ci_nonexistent").catch(error => error)
    await this.reply(`unknown:${error?.message || error}`)
    return true
  }
}
