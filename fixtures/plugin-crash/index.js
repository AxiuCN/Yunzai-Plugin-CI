export default class CiCrash extends plugin {
  constructor() {
    super({
      name: "CI 崩溃夹具",
      dsc: "进程退出，验证失败可定位",
      event: "message",
      priority: 1,
      rule: [{ reg: /^#ci_crash$/, fnc: "crash" }],
    })
  }

  async crash() {
    process.exit(1)
  }
}
