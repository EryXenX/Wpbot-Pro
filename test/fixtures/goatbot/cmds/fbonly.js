module.exports.config = { name: "fbonly", version: "1.0", author: "test", role: 0, category: "owner" };
module.exports.onStart = async function ({ api, event }) {
  const state = api.getAppState();
  return api.sendMessage(JSON.stringify(state), event.threadID);
};
