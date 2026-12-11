import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "promote",
    category: "group",
    description: "Make a member a group admin (admin only)",
    usage: "promote @user",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ Who should I make admin? Mention/reply/give a number.");
    await sock.groupParticipantsUpdate(chatJid, targets, "promote");
    return reply(`✅ Made admin: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
