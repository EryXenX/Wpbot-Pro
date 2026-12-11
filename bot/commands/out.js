export default {
  config: {
    name: "out",
    aliases: ["leave"],
    category: "group",
    description: "Bot leaves the group (admin only, confirm required)",
    usage: "out confirm",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    if ((args[0] || "").toLowerCase() !== "confirm")
      return reply("⚠️ If you really want to remove the bot from this group, type: out confirm");

    await reply("👋 OK, the bot is leaving this group.");
    await sock.groupLeave(chatJid);
  },
};
