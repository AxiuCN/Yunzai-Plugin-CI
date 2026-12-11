export function normalizeMessage(message) {
  if (typeof message === "string") return [{ type: "text", data: { text: message } }]
  if (!Array.isArray(message)) return []
  return message.map(item => {
    if (typeof item === "string") return { type: "text", data: { text: item } }
    if (item?.type && item.data) return { type: item.type, data: { ...item.data } }
    const { type, ...data } = item || {}
    return { type: type || "text", data }
  })
}

export function textOf(message) {
  return normalizeMessage(message)
    .filter(item => item.type === "text")
    .map(item => String(item.data?.text ?? ""))
    .join("")
}

export function at(qq) {
  return { type: "at", data: { qq: String(qq) } }
}

export function text(value) {
  return { type: "text", data: { text: String(value) } }
}

export function image({ file, url }) {
  return { type: "image", data: { file, url } }
}

/** CQ 码里的文本转义：& [ ] , 四个字符。 */
function escapeCq(value) {
  return String(value)
    .replaceAll("&", "&#38;")
    .replaceAll("[", "&#91;")
    .replaceAll("]", "&#93;")
    .replaceAll(",", "&#44;")
}

/**
 * 把消息段还原成 OneBot v11 的 raw_message（CQ 码串）。
 * 真实协议里 raw_message 与 message 是同一份内容两种形态，只给纯文本会让两者对不上。
 */
export function toCqString(message) {
  return normalizeMessage(message)
    .map(item => {
      if (item.type === "text") return escapeCq(item.data?.text ?? "")
      const params = Object.entries(item.data || {})
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([key, value]) => `${key}=${escapeCq(value)}`)
        .join(",")
      return `[CQ:${item.type}${params ? `,${params}` : ""}]`
    })
    .join("")
}

export function reply(id) {
  return { type: "reply", data: { id: String(id) } }
}
