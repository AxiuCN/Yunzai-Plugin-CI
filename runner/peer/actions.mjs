import { ActionError } from "./envelope.mjs"

function groupOf(identity, groupId) {
  const id = String(groupId)
  return identity.groups.find(group => group.id === id)
}

function friendOf(identity, userId) {
  const id = String(userId)
  return identity.friends.find(friend => friend.id === id)
}

function memberOf(group, userId) {
  const id = String(userId)
  return group?.members.find(member => member.id === id)
}

function groupInfo(group) {
  return {
    group_id: Number(group.id),
    group_name: group.name,
    member_count: group.members.length,
    max_member_count: 500,
  }
}

function memberInfo(group, member) {
  return {
    group_id: Number(group.id),
    user_id: Number(member.id),
    nickname: member.nickname,
    card: member.card || "",
    role: member.role,
    join_time: 0,
    last_sent_time: 0,
  }
}

export function createActions({ identity, state }) {
  const send = (params, messageType) => {
    const groupId = params.group_id !== undefined ? String(params.group_id) : null
    const userId = params.user_id !== undefined ? String(params.user_id) : null
    const message = params.message
    const messageId = state.nextMessageId()
    const record = {
      message_id: messageId,
      message_type: messageType,
      group_id: groupId ? Number(groupId) : undefined,
      user_id: userId ? Number(userId) : undefined,
      message,
      text: "",
      time: Math.floor(Date.now() / 1000),
    }
    state.onMessage(record)
    return { message_id: messageId }
  }

  return {
    _set_model_show: () => ({}),

    get_login_info: () => ({
      user_id: Number(identity.selfId),
      nickname: "CI Bot",
    }),

    get_version_info: () => ({
      app_name: "CI Peer",
      app_version: "1.0.0",
      app_full_name: "CI Peer v1.0.0",
      protocol_version: "v11",
    }),

    get_online_clients: () => ({ clients: [] }),

    get_guild_service_profile: () => ({}),

    get_guild_list: () => [],

    get_cookies: () => ({ cookies: "" }),

    get_csrf_token: () => ({ token: "" }),

    get_friend_list: () =>
      identity.friends.map(friend => ({
        user_id: Number(friend.id),
        nickname: friend.nickname,
        remark: friend.nickname,
      })),

    get_group_list: () => identity.groups.map(groupInfo),

    get_group_member_list: params => {
      const group = groupOf(identity, params.group_id)
      if (!group) throw new ActionError(1404, `群不存在：${params.group_id}`)
      return group.members.map(member => memberInfo(group, member))
    },

    get_group_info: params => {
      const group = groupOf(identity, params.group_id)
      if (!group) throw new ActionError(1404, `群不存在：${params.group_id}`)
      return groupInfo(group)
    },

    get_group_member_info: params => {
      const group = groupOf(identity, params.group_id)
      const member = memberOf(group, params.user_id)
      if (!member) throw new ActionError(1404, `群成员不存在：${params.user_id}`)
      return memberInfo(group, member)
    },

    get_stranger_info: params => {
      const friend = friendOf(identity, params.user_id)
      return {
        user_id: Number(params.user_id),
        nickname: friend?.nickname || "",
        sex: "unknown",
        age: 0,
      }
    },

    send_msg: params => {
      const type = params.group_id !== undefined ? "group" : "private"
      return send(params, type)
    },

    send_group_msg: params => send(params, "group"),

    send_private_msg: params => send(params, "private"),

    delete_msg: () => ({}),

    get_msg: params => {
      const record = state.messages.get(String(params.message_id))
      if (!record) throw new ActionError(1404, `消息不存在：${params.message_id}`)
      return record
    },

    send_like: () => ({}),

    set_group_ban: () => ({}),
    set_group_whole_ban: () => ({}),
    set_group_kick: () => ({}),
    set_group_card: () => ({}),
    set_group_admin: () => ({}),
    set_group_leave: () => ({}),
    set_group_name: () => ({}),
    set_group_special_title: () => ({}),

    set_friend_add_request: () => ({}),
    set_group_add_request: () => ({}),

    get_group_honor_info: () => ({ current_talkative: null }),

    get_group_msg_history: () => ({ messages: [] }),
    get_friend_msg_history: () => ({ messages: [] }),
    get_forward_msg: () => ({ messages: [] }),

    send_group_forward_msg: params =>
      send({ group_id: params.group_id, message: params.messages }, "group"),
    send_private_forward_msg: params =>
      send({ user_id: params.user_id, message: params.messages }, "private"),

    upload_group_file: () => ({ file_id: "ci-file" }),
    upload_private_file: () => ({ file_id: "ci-file" }),
    get_group_file_url: () => ({ url: "" }),
    get_private_file_url: () => ({ url: "" }),
    get_group_root_files: () => ({ files: [], folders: [] }),
    get_group_files_by_folder: () => ({ files: [], folders: [] }),
    get_group_file_system_info: () => ({
      file_count: 0,
      limit_count: 0,
      used_space: 0,
      total_space: 0,
    }),

    get_essence_msg_list: () => [],
    set_essence_msg: () => ({}),
    delete_essence_msg: () => ({}),

    send_group_sign: () => ({}),
    set_qq_profile: () => ({}),
    set_qq_avatar: () => ({}),
    get_credentials: () => ({ cookies: "", csrf_token: "" }),
    get_status: () => ({ online: true, good: true }),
    can_send_image: () => ({ yes: true }),
    can_send_record: () => ({ yes: true }),
  }
}
