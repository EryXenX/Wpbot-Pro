// WhatsApp equivalent of GoatBot out: the bot leaves the group (groupLeave).
// `out confirm` is required to prevent accidental use, group admin only.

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
    // no message can be sent after leaving — goodbye first, then leave
    await reply("👋 OK, the bot is leaving this group.");
    await sock.groupLeave(chatJid);
  },
};
