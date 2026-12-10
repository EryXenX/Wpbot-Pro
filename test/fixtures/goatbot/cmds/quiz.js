module.exports = {
  config: { name: "quiz", version: "1.0", author: "test", countDown: 0, role: 0, category: "game" },
  onStart: async function ({ message, event }) {
    const info = await message.reply("2+2 = ? reply with answer");
    global.GoatBot.onReply.set(info.messageID, { commandName: "quiz", author: event.senderID, answer: "4" });
  },
  onReply: async function ({ message, event, Reply }) {
    return message.reply(event.body.trim() === Reply.answer ? "correct!" : "wrong");
  }
};
