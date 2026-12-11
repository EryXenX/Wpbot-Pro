export default {
  config: {
    name: "antilink",
    category: "group",
    description: "Anti-link on/off — deletes messages with links (admin only)",
    usage: "antilink on | off",
    role: 1,
    groupOnly: true,
  },
  async run({ chatJid, args, store, reply }) {
    const arg = (args[0] || "").toLowerCase();
    if (arg !== "on" && arg !== "off") {
      const current = store.group(chatJid).antilink ? "ON ✅" : "OFF ❌";
      return reply(`🔗 Anti-link is now: ${current}\nTo change: antilink on / antilink off`);
    }
    store.setGroup(chatJid, "antilink", arg === "on");
    return reply(arg === "on" ? "✅ Anti-link ON — links will be deleted from now on." : "❌ Anti-link OFF.");
  },
};
