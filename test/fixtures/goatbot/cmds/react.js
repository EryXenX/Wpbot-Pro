module.exports = {
  config: { name: "react", version: "1.0", author: "test", countDown: 0, role: 0, category: "fun" },
  onStart: async function ({ message }) {
    const info = await message.reply("react to this");
    global.GoatBot.onReaction.set(info.messageID, { commandName: "react" });
  },
  onReaction: async function ({ api, event }) {
    return api.sendMessage(`you reacted ${event.reaction}`, event.threadID);
  }
};
