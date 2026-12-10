module.exports = {
  config: { name: "welcome", version: "1.0", author: "test", category: "events" },
  langs: { en: { hello: "hello new member %1" } },
  onStart: async function ({ threadsData, message, event, getLang }) {
    if (event.logMessageType !== "log:subscribe") return;
    const threadData = await threadsData.get(event.threadID);
    if (!threadData.settings.sendWelcomeMessage) return;
    const user = event.logMessageData.addedParticipants[0];
    return message.send(getLang("hello", user.fullName));
  }
};
