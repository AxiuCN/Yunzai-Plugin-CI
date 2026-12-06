export class ContractError extends Error {
  constructor(message) {
    super(message)
    this.name = "ContractError"
    this.exitCode = 3
  }
}

export class EnvironmentError extends Error {
  constructor(message, cause) {
    super(message)
    this.name = "EnvironmentError"
    this.exitCode = 2
    this.cause = cause
  }
}

export class TestFailure extends Error {
  constructor(message, detail) {
    super(message)
    this.name = "TestFailure"
    this.exitCode = 1
    this.detail = detail
  }
}
