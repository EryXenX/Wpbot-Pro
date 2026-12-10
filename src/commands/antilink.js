export default {
  config: {
    name: "antilink",
    category: "group",
    description: "Anti-link on/off — link দিলে message delete (admin only)",
    usage: "antilink on | off",
    role: 1,
    groupOnly: true,
  },
  async run({ chatJid, args, store, reply }) {
    const arg = (args[0] || "").toLowerCase();
    if (arg !== "on" && arg !== "off") {
      const current = store.group(chatJid).antilink ? "ON ✅" : "OFF ❌";
      return reply(`🔗 Anti-link এখন: ${current}\nবদলাতে: antilink on / antilink off`);
    }
    store.setGroup(chatJid, "antilink", arg === "on");
    return reply(arg === "on" ? "✅ Anti-link ON — এখন থেকে link delete হবে।" : "❌ Anti-link OFF।");
  },
};
