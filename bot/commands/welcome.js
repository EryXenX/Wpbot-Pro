export default {
  config: {
    name: "welcome",
    category: "group",
    description: "Welcome/goodbye message on/off (admin only)",
    usage: "welcome on | off",
    role: 1,
    groupOnly: true,
  },
  async run({ chatJid, args, store, reply }) {
    const arg = (args[0] || "").toLowerCase();
    if (arg !== "on" && arg !== "off") {
      const current = store.group(chatJid).welcome ? "ON ✅" : "OFF ❌";
      return reply(`👋 Welcome এখন: ${current}\nবদলাতে: welcome on / welcome off`);
    }
    store.setGroup(chatJid, "welcome", arg === "on");
    return reply(arg === "on" ? "✅ Welcome ON।" : "❌ Welcome OFF।");
  },
};
