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

export function reply(id) {
  return { type: "reply", data: { id: String(id) } }
}
