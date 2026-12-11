// WhatsApp equivalent of GoatBot boxinfo: group name/description/member/admin
// info via Baileys groupMetadata. nativeOverride —
// the native one runs instead of the drop-in boxinfo (alias boxinfo).

import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "groupinfo",
    aliases: ["boxinfo", "gcinfo"],
    category: "group",
    description: "Group info: name, description, member and admin list",
    usage: "groupinfo",
    role: 0,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, reply }) {
    const meta = await sock.groupMetadata(chatJid);
    const participants = meta.participants || [];
    const admins = participants.filter((p) => p.admin === "admin" || p.admin === "superadmin");
    const lines = [
      `👥 *${meta.subject || "Group"}*`,
      `› ID      : ${chatJid}`,
      `› Members : ${participants.length}`,
      `› Admins  : ${admins.length}`,
    ];
    if (meta.creation)
      lines.push(`› Created : ${new Date(meta.creation * 1000).toISOString().slice(0, 10)}`);
    if (meta.announce) lines.push("› Mode    : Only admins can send messages");
    if (meta.desc) lines.push("", `📝 ${String(meta.desc).slice(0, 500)}`);
    if (admins.length)
      lines.push("", "👑 Admins: " + admins.slice(0, 20).map((p) => "@" + jidNumber(p.id)).join(", "));
    return reply({ text: lines.join("\n"), mentions: admins.slice(0, 20).map((p) => p.id) });
  },
};
