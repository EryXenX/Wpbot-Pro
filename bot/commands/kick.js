import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "kick",
    aliases: ["remove"],
    category: "group",
    description: "Remove a member from the group (admin only)",
    usage: "kick @user | reply to kick | kick 8801XXXXXXXXX",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ Who should I kick? Mention, reply, or give a number.");
    await sock.groupParticipantsUpdate(chatJid, targets, "remove");
    return reply(`✅ Kicked: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
