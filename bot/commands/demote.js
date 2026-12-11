import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "demote",
    category: "group",
    description: "Demote an admin to a regular member (admin only)",
    usage: "demote @user",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ Whose admin should I remove? Mention/reply/give a number.");
    await sock.groupParticipantsUpdate(chatJid, targets, "demote");
    return reply(`✅ Admin removed: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
