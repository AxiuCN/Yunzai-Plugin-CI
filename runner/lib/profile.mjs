import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { ContractError } from "./errors.mjs"

const DEFAULT_IDENTITY = {
  selfId: "10000001",
  masterId: "10000002",
  groups: [
    {
      id: "200000001",
      name: "CI 测试群",
      members: [
        { id: "10000002", nickname: "主人", role: "owner" },
        { id: "10000003", nickname: "测试用户", role: "member" },
      ],
    },
  ],
  friends: [{ id: "10000003", nickname: "测试用户" }],
}

function asArray(value, name) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new ContractError(`profile.${name} 必须是数组`)
  return value
}

function normalizeId(value, field) {
  const str = String(value ?? "").trim()
  if (!/^\d+$/.test(str)) throw new ContractError(`${field} 必须是数字字符串：${value}`)
  return str
}

function normalizeMember(member, groupId) {
  const id = normalizeId(member?.id ?? member?.user_id, `group ${groupId} member.id`)
  return {
    id,
    nickname: String(member?.nickname ?? member?.name ?? id),
    card: String(member?.card ?? ""),
    role: ["owner", "admin", "member"].includes(member?.role) ? member.role : "member",
  }
}

export function normalizeIdentity(raw = {}) {
  const identity = { ...DEFAULT_IDENTITY, ...raw }
  const selfId = normalizeId(identity.selfId, "identity.selfId")
  const masterId = normalizeId(identity.masterId, "identity.masterId")
  const groups = asArray(identity.groups, "identity.groups").map(group => {
    const id = normalizeId(group?.id ?? group?.group_id, "identity.groups[].id")
    const members = asArray(group.members, "identity.groups[].members")
    return {
      id,
      name: String(group?.name ?? group?.group_name ?? `测试群 ${id}`),
      members: (members.length ? members : DEFAULT_IDENTITY.groups[0].members).map(m =>
        normalizeMember(m, id),
      ),
    }
  })
  const friends = asArray(identity.friends, "identity.friends").map(friend => ({
    id: normalizeId(friend?.id ?? friend?.user_id, "identity.friends[].id"),
    nickname: String(friend?.nickname ?? friend?.name ?? ""),
  }))
  if (!groups.length) throw new ContractError("profile.identity.groups 至少需要一个群")
  if (!friends.length) friends.push({ id: "10000003", nickname: "测试用户" })
  return { selfId, masterId, groups, friends }
}

/**
 * 读取 profile。`explicit` 表示调用方显式传了 `--profile`：
 * 此时文件不存在按契约错误处理，不静默退回默认值（否则路径写错也照跑）。
 */
export async function loadProfile({ pluginDir, profilePath = "ci/profile.mjs", explicit = false }) {
  const absolute = path.isAbsolute(profilePath)
    ? profilePath
    : path.join(pluginDir, profilePath)
  let raw
  if (!fs.existsSync(absolute)) {
    if (explicit) throw new ContractError(`--profile 指向的文件不存在：${absolute}`)
    raw = { schema: 1 }
  } else {
    try {
      const mod = await import(pathToFileURL(absolute).href + `?t=${Date.now()}`)
      raw = mod.default
    } catch (error) {
      throw new ContractError(`读取 profile 失败：${absolute}\n${error?.stack || error}`)
    }
  }
  if (!raw || typeof raw !== "object") throw new ContractError("profile 必须默认导出一个对象")
  if (raw.schema !== 1) throw new ContractError(`不支持的 profile.schema：${raw.schema}`)
  const identity = normalizeIdentity(raw.identity)
  return {
    schema: 1,
    pluginDir,
    plugin: { dir: raw.plugin?.dir ?? "." },
    companions: asArray(raw.companions, "companions"),
    framework: { ref: raw.framework?.ref ?? null },
    config: raw.config ?? null,
    install: { builtDependencies: asArray(raw.install?.builtDependencies, "install.builtDependencies") },
    tools: asArray(raw.tools, "tools"),
    identity,
    fixtures: asArray(raw.fixtures, "fixtures"),
    e2e: {
      dirs: raw.e2e?.dirs ?? ["test/e2e"],
      requiresSecrets: asArray(raw.e2e?.requiresSecrets, "e2e.requiresSecrets"),
      allowEmpty: Boolean(raw.e2e?.allowEmpty),
      allowAllUnsupported: Boolean(raw.e2e?.allowAllUnsupported),
      timeouts: {
        scenario: Number(raw.e2e?.timeouts?.scenario ?? 60000),
        expect: Number(raw.e2e?.timeouts?.expect ?? 10000),
      },
    },
    raw,
  }
}
