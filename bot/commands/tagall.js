// WhatsApp equivalent of GoatBot tag: mentions everyone in the group.
// Group admin only (role 1) due to spam/ban risk, at most
// 512 people per message (the rest are skipped, with a note). nativeOverride.

import { jidNumber } from "../../func/utils.js";

const MAX_MENTIONS = 512;

export default {
  config: {
    name: "tagall",
    aliases: ["tag"],
    category: "group",
    description: "Mention everyone in the group (admin only)",
    usage: "tagall [message]",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    const meta = await sock.groupMetadata(chatJid);
    const ids = (meta.participants || []).map((p) => p.id).filter(Boolean);
    if (!ids.length) return reply("❌ No members found in the group.");
    const mentioned = ids.slice(0, MAX_MENTIONS);
    const head = args.length ? `📢 ${args.join(" ")}` : "📢 Calling everyone!";
    const lines = [head, "", mentioned.map((id) => "@" + jidNumber(id)).join(" ")];
    if (ids.length > mentioned.length)
      lines.push("", `ℹ️ Mentioned the first ${mentioned.length} of ${ids.length} people.`);
    return reply({ text: lines.join("\n"), mentions: mentioned });
  },
};
