# GoatBot-Pro command এখানে রাখো

GoatBot-Pro-এর `scripts/cmds/` থেকে যেকোনো `.js` ফাইল **কোনো change ছাড়া**
এখানে copy করে bot restart দিলেই WhatsApp-এ চলবে।

চলবে: `config` (name/aliases/role/countDown/category/guide/langs),
`onStart`, `onChat`, `onEvent`, `onReply`, `onReaction`, `onLoad`,
`onFirstChat`, আর context-এর `api`, `message`, `event`, `args`,
`usersData`, `threadsData`, `globalData`, `dashBoardData`, `getLang`,
`role`, `prefix`, `commandName`, `envCommands/envEvents/envGlobal`।
`global.GoatBot.onReply.set(...)` / `onReaction.set(...)`-ও কাজ করে।

একই নামের native command (`bot/commands/`) থাকলে এখানকারটাই জিতবে।
`.eg.js` ফাইল GoatBot-এর মতোই skip হয়। Load fail হলে bot বন্ধ হবে না,
log-এ কারণসহ warning আসবে।

চলবে না (Facebook-only): `api.getAppState()`, `api.getCookies()`,
`api.changeAvatar()`, `api.getUID()`, `graph.facebook.com` avatar,
Facebook thread color/emoji/nickname (এগুলো no-op, error না)।
`canvas` লাগে এমন command-এর জন্য আলাদা করে `npm install canvas` লাগবে।
`axios` আর `fs-extra` আগে থেকেই install করা আছে।
