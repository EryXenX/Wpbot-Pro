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
| humanizer (delay/typing/cooldown/maxPerMinute) | ported+ | `func/antiban.js` — jitter সহ random delay |
| anti-ban (নতুন, GoatBot-এ ছিল না এভাবে) | equivalent | rate limit user/group/global, duplicate/broadcast guard, warmup, first-contact guard, send queue |
| noPrefix (admin prefix ছাড়া) | ported | handler |
| adminOnly + ignoreCommand | ported | handler |
| whiteListMode / whiteListModeThread | ported | handler gate |
| antiInbox | ported | handler (inbox-এ command বন্ধ) |
| reactUnsend | ported | reaction-এ message delete |
| hideNotiMessage | ported | handler notification hide |
| logEvents | ported | message log on/off |
| language + languages/*.lang | ported | `languages/en.lang`, `bn.lang`, `func/lang.js` getLang %1 |
| languages/cmds/*.js, events/*.js (per-command lang) | equivalent | compat layer-এর getLang command-এর নিজের `langs` থেকে পড়ে |
| database type sqlite/mongodb (+json) | ported | `database/database.js` — node:sqlite / আসল mongodb driver (env MONGODB_URI) / JSON |
| database controller usersData/threadsData/globalData/dashBoardData | ported | `bot/goatbot/data.js`, backend-এ persist |
| bot/handler (onStart/onChat/onEvent/onReply/onReaction/onFirstChat, role, countDown, aliases) | ported | `bot/handler.js` + `bot/goatbot/` compat layer |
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

## Handler behavior audit (2026-12-11, GoatBot-Pro bot/handler/handlerEvents.js + handlerAction.js ধরে)

| Behavior | Status |
|---|---|
| prefix-only → `𝗛𝗲𝘆! I'm alive` exact template | ✅ handler + lang `handlerEvents.prefixOnly` |
| command not found → Levenshtein suggestion top 3 exact template | ✅ native + compat command মিলিয়ে |
| user/thread banned, onlyAdminBox, adminOnly — exact template, GoatBot order-এ (notFound-এর আগে) | ✅ |
| role 1/2 message exact (`onlyAdmin`/`onlyAdminBot2`), onReply/onReaction variant সহ | ✅ |
| countDown (default 1s) waiting message exact, সফল run-এর পর timestamp | ✅ |
| errorOccurred 1–7 exact template (time, cmd, stack 5 line) | ✅ |
| cannotFindCommand(Name) onReply/onReaction | ✅ |
| SyntaxError exact template | ✅ |
| onChat/onFirstChat role-object check, handler-return-এ banned gate | ✅ |
| onAnyEvent | ✅ (আগে ছিল না, যোগ হয়েছে) |
| onEvent group update (log:thread-name/description) | ✅ groups.update wiring |
| per-thread prefix/lang/hideNotiMessage/setRole/aliases | ✅ |
| analytics count (globalData) | ✅ |
| handlerCheckData: প্রথম message-এ user/thread record তৈরি | ✅ |
| autoseen markAsRead | ✅ config `autoseen.enable` default true |
| reactUnsend | ✅ আগের থেকেই |
| antiInbox silent, whiteList silent | ✅ |
| welcome/leave default | native welcome setting on থাকলে; GoatBot-এরটা scripts/events ফাইল দিয়ে (drop-in চলে) |
| presence/typ/read_receipt hook | GoatBot-এও খালি placeholder — WhatsApp-এ equivalent নাই |
| E2EE thread special-case | impossible/লাগে না — WhatsApp নিজেই E2EE |
| scripts/events default: antileave/checkwarn/logsbot/autoUpdateInfoThread/welcome custom text+bot-added | ✅ native handler-এ (config `events.*` toggle) |
| welcome canvas card | ❌ নাই — plain text + mention (avatar canvas বাকি) |
| languages ar/hi/tl/vi + cmds/events sub-lang | ❌ শুধু en/bn; compat getLang command-এর নিজের langs পড়ে |
| scripts/cmds 163টা native equivalent | ❌ native 13টা; বাকিগুলা drop-in compat-এ চলবে (FB-only বাদে) |

## System audit (config/index/dashboard/database/utils) — 2026-12-11

- 🔴 Fixed: index.js `pino` import missing ছিল (start-এ crash হতো) → import যোগ।
- Fixed: `bot/custom.js` hook (start-এ load), `.bot.pid` double-instance lock, daily backup তৈরি (`data/backup-<date>-db.json` + goatbot-data) + restoreBackup দুটোই restore করে, keepAlive `RENDER_EXTERNAL_HOSTNAME`, autoUptime env URL (API_SERVER_EXTERNAL/REPL_*), configCommands `envGlobal.goatbotApikey/weatherApiKey` placeholder।
- Partial/No (honest): supervisor child-spawn/restart-budget নাই (pid lock + host restart-এর উপর নির্ভর), `EryXenX.js` stub (bootstrap index.js-এ), `utils.js` GoatBot 30k library-র বেশিরভাগ নাই (compat global.utils শুধু getPrefix/log/splitPage, drive throw), dashboard register/login/verifyfbid/views নাই (token status equivalent), database per-model controller নাই (blob KV persist), `func/colors|prism` ও logger loading/logColor নাই, updater apply করে না (update.js git pull করে), dead config keys: dashBoard.expireVerifyCode, serverUptime.socket.*, database.autoSyncWhenStart/autoRefreshThreadInfoFirstTime/uriMongodb (URI env-only), autoLoadScripts.ignoreCmds/ignoreEvents, autoReloginWhenChangeAccount, autoRestartWhenListenError, optionsWa.autoMarkRead/selfListenEvent, restartListen.delayAfterStopListening, logEvents sub-keys, notiWhenListenError config token values (env-only)।
- Audit limit: GitHub connector 429-এর কারণে bot/login/*, dashboard sub-file, database controller/models, logger/*, updater.js upstream content পড়া হয়নি — নাম/size/config-key ভিত্তিতে বিচার, behavior unverified।

## Run 2026-12-11 02:30 (Asia/Dhaka)
- ✅ `func/goat-utils.js` নতুন: global.utils expansion (getTime timeZone সহ, convertTime, randomString/Number, removeVietnameseTones, isURL, formatNumber, sleep, escapeRegex, getStreamFromURL/downloadFile, splitPage) — নিজে লেখা equivalent, upstream copy না।
- ✅ Dead config wired: `autoLoadScripts.ignoreCmds/ignoreEvents` (filename বা command name, string/array), `optionsWa.autoMarkRead` (autoseen-এর বিকল্প), `logEvents` sub-key gate (message/event/message_reaction + disableAll)।
- ✅ Bug fix: `goat.load()` reload-এ commands/eventCommands clear করে — deleted/ignored command আর থেকে যায় না।
- Test: 39/39 pass (নতুন 3টা), syntax OK। Push/login হয়নি। বাকি বড় gap: welcome canvas card, ar/hi/tl/vi lang, native cmds বাড়ানো, utils-এর বাকি অংশ (drive ইত্যাদি impossible/throw)।
