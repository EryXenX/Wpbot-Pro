module.exports = {
  config: { name: "kick", version: "1.3", author: "test", countDown: 0, role: 1, category: "owner",
    guide: { en: "   {pn} @tags: kick tagged members" } },
  langs: { en: { needAdmin: "Please add admin for bot before using this feature" } },
  onStart: async function ({ message, event, args, threadsData, api, getLang }) {
    const adminIDs = await threadsData.get(event.threadID, "adminIDs");
    if (!adminIDs.includes(api.getCurrentUserID())) return message.reply(getLang("needAdmin"));
    const uids = Object.keys(event.mentions || {});
    if (!args[0] && !event.messageReply) return message.SyntaxError();
    const target = uids[0] || event.messageReply.senderID;
    await api.removeUserFromGroup(target, event.threadID);
    return message.reply(`kicked ${target}`);
  }
};
