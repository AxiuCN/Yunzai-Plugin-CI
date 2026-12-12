import fs from "node:fs"
import path from "node:path"
import { ok, fail, ActionError } from "./envelope.mjs"
import { normalizeMessage, textOf, toCqString, at as atSegment, text as textSegment } from "./segments.mjs"
import { createActions } from "./actions.mjs"
import { TestFailure } from "../lib/errors.mjs"

const IDLE_READY_MS = 600

/**
 * 组装消息段：没有文本就不塞空文本段（框架会把空文本当一条消息处理）。
 * 两样都没有说明场景写错了，直接报出来，而不是发一条空消息让断言更难查。
 */
function buildMessage(text, segments, label) {
  if (!text && !segments.length) {
    throw new TestFailure(`${label}为空：text 与 segments 至少给一个`)
  }
  const message = []
  if (text) message.push(textSegment(text))
  message.push(...segments)
  return message
}

export class OneBotPeer {
  constructor({ url, identity, log, frameFile, mediaDir, expectTimeout = 10000 }) {
    this.url = url
    this.identity = identity
    this.log = log
    this.expectTimeout = expectTimeout
    this.frameLog = []
    this.messages = []
    this.cursor = 0
    this.waiters = []
    this.echoId = 0
    this.lastActionAt = 0
    this.loginAt = 0
    this.actionsSeen = []
    this.memberLists = new Set()
    this.unknownActions = []
    this.actionLog = []
    this.actionWaiters = []
    this.actionCursor = 0
    this.state = {
      messageId: 1,
      nextMessageId: () => this.state.messageId++,
      messages: new Map(),
      onMessage: record => this.onOutboundMessage(record),
    }
    this.handlers = createActions({ identity, state: this.state })
    this.mediaDir = mediaDir
    if (mediaDir) fs.mkdirSync(mediaDir, { recursive: true })
    this.frameStream = frameFile
      ? (fs.mkdirSync(path.dirname(frameFile), { recursive: true }),
        fs.createWriteStream(frameFile, { flags: "a" }))
      : null
    this.closed = false
  }

  /**
   * 连接并握手。
   *
   * 框架先监听 2536、再注册 OneBot 适配器路径，两者之间有几百毫秒窗口
   * （Windows 上插件多时更明显）。首次连接失败只代表“适配器还没挂上”，
   * 不代表环境坏了，所以在 retryWindow 内退避重试；整段窗口用完才算环境失败。
   */
  async connect({ timeout = 15000, retryWindow = 180000, retryInterval = 500 } = {}) {
    const deadline = Date.now() + retryWindow
    let lastError = null
    for (;;) {
      this.closed = false
      this.connectAttempts = (this.connectAttempts || 0) + 1
      const attempt = this.connectAttempts
      this.log?.(`[peer] connect #${attempt} → ${this.url}`)
      try {
        await this.connectOnce({ timeout, attempt })
        return this
      } catch (error) {
        lastError = error
        this.log?.(`[peer] 第 #${attempt} 次连接失败：${error?.message || error}`)
        this.ws = null
        this.closed = false
        if (Date.now() >= deadline) break
        await new Promise(resolve => setTimeout(resolve, retryInterval))
      }
    }
    throw new TestFailure(
      `peer 连接失败（${this.connectAttempts} 次，${retryWindow}ms 内未就绪）：${lastError?.message || "未知错误"}`,
    )
  }

  connectOnce({ timeout, attempt }) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url)
      this.ws = ws
      let settled = false
      const timer = setTimeout(() => {
        settle(() => reject(new TestFailure(`peer 连接超时：${this.url}`)))
        try {
          ws.close()
        } catch {}
      }, timeout)
      const settle = fn => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        fn()
      }
      ws.addEventListener("open", () => {
        this.log?.(`[peer] open #${attempt}`)
        this.sendRaw({
          post_type: "meta_event",
          meta_event_type: "lifecycle",
          sub_type: "connect",
          self_id: Number(this.identity.selfId),
          time: Math.floor(Date.now() / 1000),
        })
        this.record({ dir: "out", kind: "meta", payload: { lifecycle: "connect" } })
        settle(() => resolve())
      })
      ws.addEventListener("message", event => this.onRaw(event.data))
      ws.addEventListener("error", event => {
        settle(() => reject(new TestFailure(`peer 连接错误：${event?.message || "WebSocket error"}`)))
        try {
          ws.close()
        } catch {}
      })
      ws.addEventListener("close", event => {
        if (!settled) {
          settle(() =>
            reject(
              new TestFailure(
                `peer 连接关闭（code=${event.code}, reason=${event.reason || "无"}）`,
              ),
            ),
          )
          return
        }
        // 建连之后的断开：让等待者立刻失败，不再干等超时
        if (this.ws !== ws) return
        this.closed = true
        const error = new TestFailure(
          `peer 连接关闭（code=${event.code}, reason=${event.reason || "无"}）`,
        )
        for (const waiter of this.waiters.splice(0)) {
          clearTimeout(waiter.timer)
          waiter.reject(error)
        }
        for (const waiter of this.actionWaiters.splice(0)) {
          clearTimeout(waiter.timer)
          waiter.reject(error)
        }
      })
    })
  }

  async waitReady({ timeout = 120000 } = {}) {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      if (this.closed) throw new TestFailure("peer 在就绪前断开")
      const idle = Date.now() - this.lastActionAt
      const loggedIn = this.actionsSeen.includes("get_login_info")
      const membersLoaded =
        this.memberLists.size >= this.identity.groups.length ||
        (this.loginAt > 0 && Date.now() - this.loginAt > 2000)
      if (loggedIn && membersLoaded && idle > IDLE_READY_MS) return
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new TestFailure(`peer 握手未在 ${timeout}ms 内完成`)
  }

  sendRaw(payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new TestFailure("peer 未连接，无法发送")
    }
    this.ws.send(JSON.stringify(payload))
  }

  onRaw(raw) {
    let data
    try {
      data = JSON.parse(String(raw))
    } catch {
      this.record({ dir: "in", kind: "invalid", payload: String(raw).slice(0, 500) })
      return
    }
    if (data.action) {
      // 动作处理是异步的：不接住拒绝就会变成 unhandledRejection（连接关闭后再 sendRaw 会抛），
      // Node 默认直接终止进程，连 teardown 都不执行。
      this.handleAction(data).catch(error => {
        this.record({ dir: "out", kind: "error", error: String(error?.message || error) })
      })
      return
    }
    this.record({ dir: "in", kind: "event", payload: data })
  }

  async handleAction(request) {
    const { action, params = {}, echo } = request
    this.lastActionAt = Date.now()
    this.actionsSeen.push(action)
    this.record({ dir: "in", kind: "action", action, params: sanitize(params), echo })
    this.actionLog.push({ action, params, index: this.actionLog.length })
    this.dispatchActionWaiters()
    const handler = this.handlers[action]
    let response
    try {
      if (!handler) {
        this.unknownActions.push(action)
        throw new ActionError(1404, `unsupported action: ${action}`)
      }
      const data = await handler(params)
      if (action === "get_login_info") this.loginAt = Date.now()
      if (action === "get_group_member_list") this.memberLists.add(String(params.group_id))
      response = ok(data, echo)
    } catch (error) {
      response = fail(error?.retcode ?? 1500, error?.message || String(error), echo)
    }
    try {
      this.sendRaw(response)
      this.record({ dir: "out", kind: "response", action, echo, response: sanitize(response) })
    } catch (error) {
      // 连接已关闭：响应发不出去是预期情况，记一笔但不抛
      this.record({ dir: "out", kind: "error", action, echo, error: String(error?.message || error) })
    }
  }

  onOutboundMessage(record) {
    const message = normalizeMessage(record.message)
    record.segments = message
    record.text = textOf(message)
    this.state.messages.set(String(record.message_id), { ...record, message })
    this.record({
      dir: "out",
      kind: "message",
      message: sanitize({ ...record, message }),
    })
    this.messages.push(record)
    this.dispatchWaiters()
  }

  consume(index) {
    if (index >= this.cursor) this.cursor = index + 1
  }

  dispatchWaiters() {
    for (const waiter of [...this.waiters]) {
      // 下界取 waiter.from 与已消费游标的较大者：一条消息只由一个等待者领取。
      // 否则条件重叠的并发等待者会同时命中同一条回复，掩盖漏发。
      const from = Math.max(waiter.from, this.cursor)
      const index = this.messages.findIndex(
        (message, i) => i >= from && waiter.predicate(message),
      )
      if (index >= 0) {
        clearTimeout(waiter.timer)
        removeWaiter(this.waiters, waiter)
        waiter.resolve(this.messages[index])
        this.consume(index)
      }
    }
  }

  expectMessage({ predicate, timeout = this.expectTimeout, label = "消息" }) {
    const from = this.cursor
    const index = this.messages.findIndex((message, i) => i >= from && predicate(message))
    if (index >= 0) {
      this.consume(index)
      return Promise.resolve(this.messages[index])
    }
    return new Promise((resolve, reject) => {
      const waiter = { from, predicate, resolve, reject, timer: null }
      waiter.timer = setTimeout(() => {
        removeWaiter(this.waiters, waiter)
        reject(new TestFailure(`等待${label}超时（${timeout}ms）\n${this.frameTail()}`))
      }, timeout)
      this.waiters.push(waiter)
    })
  }

  expectGroupReply({ group, match, timeout } = {}) {
    const groupId = String(group ?? this.identity.groups[0].id)
    return this.expectMessage({
      label: `群 ${groupId} 回复`,
      timeout,
      predicate: message => {
        if (String(message.group_id) !== groupId) return false
        return matchMessage(message, match)
      },
    })
  }

  expectPrivateReply({ user, match, timeout } = {}) {
    const userId = String(user ?? this.identity.friends[0].id)
    return this.expectMessage({
      label: `用户 ${userId} 私聊回复`,
      timeout,
      predicate: message => {
        if (String(message.user_id) !== userId || message.group_id) return false
        return matchMessage(message, match)
      },
    })
  }

  expectAction(action, predicate = () => true, timeout = this.expectTimeout) {
    const from = this.actionCursor
    const index = this.actionLog.findIndex(
      (entry, i) => i >= from && entry.action === action && predicate(entry.params, entry),
    )
    if (index >= 0) {
      this.actionCursor = index + 1
      return Promise.resolve(this.actionLog[index])
    }
    return new Promise((resolve, reject) => {
      const waiter = { from, action, predicate, resolve, reject, timer: null }
      waiter.timer = setTimeout(() => {
        removeWaiter(this.actionWaiters, waiter)
        reject(
          new TestFailure(`等待动作 ${action} 超时（${timeout}ms）\n${this.frameTail()}`),
        )
      }, timeout)
      this.actionWaiters.push(waiter)
    })
  }

  dispatchActionWaiters() {
    for (const waiter of [...this.actionWaiters]) {
      const from = Math.max(waiter.from, this.actionCursor)
      const index = this.actionLog.findIndex(
        (entry, i) =>
          i >= from && entry.action === waiter.action && waiter.predicate(entry.params, entry),
      )
      if (index >= 0) {
        clearTimeout(waiter.timer)
        removeWaiter(this.actionWaiters, waiter)
        this.actionCursor = index + 1
        waiter.resolve(this.actionLog[index])
      }
    }
  }

  get selfId() {
    return this.identity.selfId
  }

  actions() {
    return this.actionLog.map(entry => ({
      action: entry.action,
      params: entry.params,
      index: entry.index,
    }))
  }

  frames() {
    return [...this.frameLog]
  }

  sendNotice(input = {}) {
    const { type, sub_type, ...rest } = input
    this.sendEvent({
      post_type: "notice",
      notice_type: type || rest.notice_type,
      sub_type,
      ...rest,
    })
  }

  sendRequest(input = {}) {
    const { type, sub_type, ...rest } = input
    this.sendEvent({
      post_type: "request",
      request_type: type || rest.request_type,
      sub_type,
      ...rest,
    })
  }

  sendEvent(event) {
    this.sendRaw({
      ...event,
      self_id: Number(this.identity.selfId),
      time: Math.floor(Date.now() / 1000),
    })
  }

  sendGroupMessage({ group, user, text = "", segments = [], atBot = false } = {}) {
    const groupId = String(group ?? this.identity.groups[0].id)
    const userId = String(user ?? this.identity.groups[0].members.at(-1)?.id ?? "10000003")
    const message = []
    if (atBot) message.push(atSegment(this.identity.selfId))
    message.push(...buildMessage(text, segments, "群消息"))
    this.sendEvent({
      post_type: "message",
      message_type: "group",
      sub_type: "normal",
      message_id: this.state.nextMessageId(),
      group_id: Number(groupId),
      user_id: Number(userId),
      font: 0,
      sender: this.senderOf(groupId, userId),
      message,
      raw_message: toCqString(message),
    })
    return { groupId, userId }
  }

  sendPrivateMessage({ user, text = "", segments = [] } = {}) {
    const message = buildMessage(text, segments, "私聊消息")
    const userId = String(user ?? this.identity.friends[0].id)
    this.sendEvent({
      post_type: "message",
      message_type: "private",
      sub_type: "friend",
      message_id: this.state.nextMessageId(),
      user_id: Number(userId),
      font: 0,
      sender: this.senderOf(null, userId),
      message,
      raw_message: toCqString(message),
    })
    return { userId }
  }

  senderOf(groupId, userId) {
    const group = groupId === null ? null : this.identity.groups.find(item => item.id === groupId)
    const member = group?.members.find(item => item.id === userId)
    // 私聊没有群成员表：昵称从 identity.friends 取，否则真实事件里的 nickname 只能退回号码
    const friend = this.identity.friends.find(item => item.id === userId)
    return {
      user_id: Number(userId),
      nickname: member?.nickname || friend?.nickname || userId,
      card: member?.card || "",
      role: member?.role || "member",
    }
  }

  record(frame) {
    this.frameLog.push(frame)
    this.frameStream?.write(JSON.stringify(frame) + "\n")
  }

  frameTail(count = 20) {
    const lines = this.frameLog.slice(-count).map(item => JSON.stringify(item))
    return `最后 ${lines.length} 帧：\n${lines.join("\n")}`
  }

  async close() {
    const error = new TestFailure("peer 已关闭")
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    for (const waiter of this.actionWaiters.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    try {
      this.ws?.close()
    } catch {}
    this.frameStream?.end()
  }
}

/** 按引用移除等待者；已不在队列时静默返回，避免 indexOf 为 -1 时误删队尾。 */
function removeWaiter(list, waiter) {
  const index = list.indexOf(waiter)
  if (index >= 0) list.splice(index, 1)
}

function matchMessage(message, match) {
  if (match === undefined) return true
  if (match instanceof RegExp) return match.test(message.text)
  if (typeof match === "function") return Boolean(match(message))
  return message.text.includes(String(match))
}

function sanitize(value) {
  if (typeof value === "string") return value.length > 2000 ? value.slice(0, 2000) + "…" : value
  if (Array.isArray(value)) return value.map(sanitize)
  if (value && typeof value === "object") {
    const output = {}
    for (const [key, item] of Object.entries(value)) {
      if (key === "file" && typeof item === "string" && item.startsWith("base64://")) {
        output[key] = `base64://<len=${item.length}>`
      } else {
        output[key] = sanitize(item)
      }
    }
    return output
  }
  return value
}