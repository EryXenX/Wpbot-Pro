// GoatBot tag-এর WhatsApp equivalent: group-এর সবাইকে mention।
// Spam/ban ঝুঁকির জন্য group admin only (role 1), এক message-এ সর্বোচ্চ
// 512 জন (এর বেশি হলে বাকিরা বাদ — note সহ)। nativeOverride।

import { jidNumber } from "../../func/utils.js";

const MAX_MENTIONS = 512;

export default {
  config: {
    name: "tagall",
    aliases: ["tag"],
    category: "group",
    description: "Group-এর সবাইকে mention (admin only)",
    usage: "tagall [message]",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    const meta = await sock.groupMetadata(chatJid);
    const ids = (meta.participants || []).map((p) => p.id).filter(Boolean);
    if (!ids.length) return reply("❌ Group-এ member পাওয়া যায়নি।");
    const mentioned = ids.slice(0, MAX_MENTIONS);
    const head = args.length ? `📢 ${args.join(" ")}` : "📢 সবাইকে ডাকা হচ্ছে!";
    const lines = [head, "", mentioned.map((id) => "@" + jidNumber(id)).join(" ")];
    if (ids.length > mentioned.length)
      lines.push("", `ℹ️ ${ids.length} জনের মধ্যে প্রথম ${mentioned.length} জনকে mention করা হয়েছে।`);
    return reply({ text: lines.join("\n"), mentions: mentioned });
  },
};
