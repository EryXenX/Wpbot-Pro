// GoatBot tid-এর WhatsApp equivalent: thread ID-র বদলে chat/group JID।

import { isGroup } from "../../func/utils.js";

export default {
  config: {
    name: "tid",
    aliases: ["threadid", "groupid"],
    category: "general",
    description: "এই chat/group-এর JID (thread ID)",
    usage: "tid",
    role: 0,
    nativeOverride: true,
  },
  async run({ chatJid, reply }) {
    return reply(`🧵 ${isGroup(chatJid) ? "Group" : "Chat"} ID : ${chatJid}`);
  },
};
