export function ok(data = null, echo) {
  return { status: "ok", retcode: 0, data, echo }
}

export function fail(retcode, wording, echo) {
  return { status: "failed", retcode, data: null, wording, echo }
}

export class ActionError extends Error {
  constructor(retcode, wording) {
    super(wording)
    this.name = "ActionError"
    this.retcode = retcode
  }
}
