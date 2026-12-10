# GoatBot-Pro → WhatsApp Bot: System Inventory

GoatBot-Pro (EryXenX/GoatBot-Pro) এর প্রতিটা system-এর status:
**ported** = হুবহু/একই আচরণ, **equivalent** = WhatsApp-এর মতো করে বানানো,
**impossible** = WhatsApp-এ হয় না (কারণসহ)।

| GoatBot-Pro system | Status | WhatsApp bot-এ কোথায় |
|---|---|---|
| config.json (সব field) | ported | `config.json` + `config.js` loader, env override |
| configCommands.json (commandBanned, envGlobal/Commands/Events) | ported | `configCommands.json`, handler + compat layer-এ wired |
| prefix, nickNameBot | ported | config.json; nickname profile-এ বসানো optional (`applyNickNameToProfile`) |
| adminBot | ported | WhatsApp owner নম্বর list (env OWNER_NUMBERS override) |
| humanizer (delay/typing/cooldown/maxPerMinute) | ported+ | `src/lib/antiban.js` — jitter সহ random delay |
| anti-ban (নতুন, GoatBot-এ ছিল না এভাবে) | equivalent | rate limit user/group/global, duplicate/broadcast guard, warmup, first-contact guard, send queue |
| noPrefix (admin prefix ছাড়া) | ported | handler |
| adminOnly + ignoreCommand | ported | handler |
| whiteListMode / whiteListModeThread | ported | handler gate |
| antiInbox | ported | handler (inbox-এ command বন্ধ) |
| reactUnsend | ported | reaction-এ message delete |
| hideNotiMessage | ported | handler notification hide |
| logEvents | ported | message log on/off |
| language + languages/*.lang | ported | `languages/en.lang`, `bn.lang`, `src/lib/lang.js` getLang %1 |
| languages/cmds/*.js, events/*.js (per-command lang) | equivalent | compat layer-এর getLang command-এর নিজের `langs` থেকে পড়ে |
| database type sqlite/mongodb (+json) | ported | `src/lib/database.js` — node:sqlite / আসল mongodb driver (env MONGODB_URI) / JSON |
| database controller usersData/threadsData/globalData/dashBoardData | ported | `src/goatbot/data.js`, backend-এ persist |
| bot/handler (onStart/onChat/onEvent/onReply/onReaction/onFirstChat, role, countDown, aliases) | ported | `src/handler.js` + `src/goatbot/` compat layer |
| bot/login/login.js (cookie/token/password/2FA) | equivalent | QR + pairing code, session persist (`session/`) |
| optionsFca.selfListen/selfListenEvent | ported | `optionsWa.selfListen` (default true — group-এ owner command) |
| optionsFca.updatePresence/listenTyping/autoMarkDelivery | equivalent | `optionsWa.updatePresence` (default false, anti-ban), autoMarkRead |
| autoReconnect / autoRestartWhenListenMqttError | equivalent | exponential backoff + jitter, max retries, **401/403-এ থামা** |
| restartListenMqtt | equivalent | `restartListen` (default off — reconnect storm ban risk) |
| autoRestart (ms/cron) | ported | index.js timer |
| autoUptime / keepAlive | ported | নিজের URL ping |
| serverUptime (+socket.io) | equivalent | HTTP `/health`; socket.io channel নাই |
| dashBoard (express, register/login/verifyfbid) | equivalent | token-protected status dashboard (`DASHBOARD_TOKEN` env); FB-verify flow প্রযোজ্য না |
| notiWhenListenMqttError (gmail/telegram/discord) | equivalent | telegram + discord webhook (env token); gmail নাই |
| autoLoadScripts | ported | scripts/cmds+events watch → reload |
| scripts/cmds (164) + scripts/events (7) | ported* | drop-in compat layer; Facebook-only API-ওয়ালা চলবে না (~38টা), canvas-ওয়ালায় package লাগবে |
| timeZone | ported | autoRestart cron-এ ব্যবহৃত |
| facebookAccount (email/pass/2FA/proxy/userAgent/cookie refresh) | impossible | WhatsApp-এ cookie/password login নাই; proxy equivalent আছে (`whatsappAccount.proxy`) |
| e2ee layer | impossible | WhatsApp নিজেই E2EE; আলাদা layer লাগে না |
| credentials.gmailAccount / gRecaptcha | impossible | dashboard FB-verify-এর জন্য ছিল; WhatsApp-এ লাগে না |
| autoRefreshFbstate / getFbstate / checkLiveCookie | impossible | fbstate/cookie WhatsApp-এ নাই; session persist equivalent |
| thread color/emoji/nickname, changeAvatar, getAppState | impossible | WhatsApp API-তে নাই (compat layer-এ no-op/error) |
| logger/ (loading, logColor), func/ (colors, prism) | equivalent | pino logger |
| update.js / updater.js / restoreBackup.js | equivalent | নাই — git pull + session/data folder backup নিজে রাখতে হবে |
| EryXenX.js / index.js entry, Dockerfile, Procfile | equivalent | index.js + Procfile + railway.json |

\* আগের হিসাব: 169 ফাইলের ~111টা চলার কথা, 38টা Facebook-specific, 20টার package লাগবে।

## ⚠️ Security note

GoatBot-Pro repo-র config.json-এ আসল credential (MongoDB URI, Gmail
client secret, reCAPTCHA secret) public-এ আছে। এই project-এ কোনোটাই
copy করা হয়নি — সব secret env দিয়ে দিতে হয়। ওই credential-গুলো
rotate করে ফেলা ভালো, কারণ public repo থেকে যে কেউ নিতে পারে।
