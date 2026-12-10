module.exports = {
  config: { name: "hello", version: "1.0", author: "test", countDown: 0, role: 0, category: "fun" },
  langs: { en: { hi: "hello, your id is %1" } },
  onChat: async function ({ message, event, getLang }) {
    if (event.body && event.body.toLowerCase() === "hi bot") return message.reply(getLang("hi", event.senderID));
  },
  onStart: async function ({ message, event, getLang }) { return message.reply(getLang("hi", event.senderID)); }
};
