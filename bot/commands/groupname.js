const MAX_SUBJECT = 100;

export default {
  config: {
    name: "groupname",
    aliases: ["setgroupname", "gcname"],
    category: "group",
    description: "Change the group name (admin only)",
    usage: "groupname <new name>",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    const name = args.join(" ").trim();
    if (!name) return reply("❌ Give a new name. E.g.: groupname Our Hangout");
    if (name.length > MAX_SUBJECT)
      return reply(`❌ Group name can be at most ${MAX_SUBJECT} characters (you gave ${name.length}).`);
    try {
      await sock.groupUpdateSubject(chatJid, name);
    } catch {
      return reply("❌ Could not change the group name — check whether the bot is a group admin.");
    }
    return reply(`✅ Group name is now: ${name}`);
  },
};
