// WhatsApp equivalent of GoatBot tid: chat/group JID instead of thread ID.

import { isGroup } from "../../func/utils.js";

export default {
  config: {
    name: "tid",
    aliases: ["threadid", "groupid"],
    category: "general",
    description: "JID of this chat/group (thread ID)",
    usage: "tid",
    role: 0,
    nativeOverride: true,
  },
  async run({ chatJid, reply }) {
    return reply(`🧵 ${isGroup(chatJid) ? "Group" : "Chat"} ID : ${chatJid}`);
  },
};
