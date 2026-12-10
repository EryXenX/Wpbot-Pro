import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "demote",
    category: "group",
    description: "Admin-কে সাধারণ member করা (admin only)",
    usage: "demote @user",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ কার admin সরাবো? Mention/reply/নম্বর দাও।");
    await sock.groupParticipantsUpdate(chatJid, targets, "demote");
    return reply(`✅ Admin সরানো হয়েছে: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
