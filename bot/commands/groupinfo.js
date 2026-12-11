// GoatBot boxinfo-এর WhatsApp equivalent: Baileys groupMetadata দিয়ে
// group-এর নাম/description/member/admin তথ্য। nativeOverride —
// drop-in boxinfo-র বদলে native চলবে (alias boxinfo)।

import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "groupinfo",
    aliases: ["boxinfo", "gcinfo"],
    category: "group",
    description: "Group-এর তথ্য: নাম, description, member ও admin list",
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
    if (meta.announce) lines.push("› Mode    : শুধু admin message পাঠাতে পারে");
    if (meta.desc) lines.push("", `📝 ${String(meta.desc).slice(0, 500)}`);
    if (admins.length)
      lines.push("", "👑 Admins: " + admins.slice(0, 20).map((p) => "@" + jidNumber(p.id)).join(", "));
    return reply({ text: lines.join("\n"), mentions: admins.slice(0, 20).map((p) => p.id) });
  },
};
