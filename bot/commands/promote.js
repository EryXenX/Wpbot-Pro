import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "promote",
    category: "group",
    description: "Member-কে group admin বানানো (admin only)",
    usage: "promote @user",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ কাকে admin বানাবো? Mention/reply/নম্বর দাও।");
    await sock.groupParticipantsUpdate(chatJid, targets, "promote");
    return reply(`✅ Admin করা হয়েছে: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
