module.exports.config = { name: "daily", aliases: ["claim"], version: "1.0", author: "test", countDown: 0, role: 0, category: "economy" };
module.exports.onStart = async function ({ api, event, usersData }) {
  const userData = await usersData.get(event.senderID);
  if (!userData.data) userData.data = {};
  const now = Date.now();
  if (now - (userData.data.lastDaily || 0) < 86400000)
    return api.sendMessage("already claimed", event.threadID, event.messageID);
  const newBalance = (userData.data.money || 0) + 500;
  await usersData.set(event.senderID, { data: { ...userData.data, money: newBalance, lastDaily: now } });
  return api.sendMessage(`claimed, balance ${newBalance}`, event.threadID, event.messageID);
};
