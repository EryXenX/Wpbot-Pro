import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "kick",
    aliases: ["remove"],
    category: "group",
    description: "Group থেকে member বের করে দেওয়া (admin only)",
    usage: "kick @user | reply করে kick | kick 8801XXXXXXXXX",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ কাকে kick করবো? Mention করো, reply করো, বা নম্বর দাও।");
    await sock.groupParticipantsUpdate(chatJid, targets, "remove");
    return reply(`✅ Kick করা হয়েছে: ${targets.map((t) => "@" + jidNumber(t)).join(", ")}`);
  },
};
