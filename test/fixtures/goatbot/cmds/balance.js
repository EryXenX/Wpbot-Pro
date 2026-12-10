module.exports.config = { name: "balance", aliases: ["bal"], version: "1.0", author: "test", countDown: 0, role: 0, category: "economy" };
module.exports.onStart = async function ({ api, event, args, usersData }) {
  const targetID = event.messageReply ? event.messageReply.senderID
    : Object.keys(event.mentions || {})[0] || event.senderID;
  const userData = await usersData.get(targetID);
  const money = userData?.data?.money ?? 100;
  const name = await usersData.getName(targetID);
  return api.sendMessage(`Balance of ${name}: $${money}`, event.threadID, event.messageID);
};
