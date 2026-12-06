export default class CiTimeout extends plugin {
  constructor() {
    super({
      name: "CI 超时夹具",
      dsc: "场景挂起后应停止后续执行",
      event: "message",
      priority: 1,
      rule: [],
    })
  }
}
