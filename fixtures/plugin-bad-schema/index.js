export default class CiBadSchema extends plugin {
  constructor() {
    super({ name: "CI 契约夹具", dsc: "schema 不合法", event: "message", priority: 1, rule: [] })
  }
}
