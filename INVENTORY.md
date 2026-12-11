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
| optionsFca.selfListen/selfListenEvent | ported | `optionsWa.selfListen` (default true — group-এ owner command) + `selfListenEvent` (false = bot-authored add/remove/reaction handler-এ ঢোকে না; groups.update-এ author নাই বলে সেখানে gate হয় না) |
| optionsFca.updatePresence/listenTyping/autoMarkDelivery | equivalent | `optionsWa.updatePresence` (default false, anti-ban), autoMarkRead |
| autoReconnect / autoRestartWhenListenMqttError | equivalent | exponential backoff + jitter, max retries, **401/403-এ থামা** |
| restartListenMqtt | equivalent | `restartListen` (default off — reconnect storm ban risk) |
| autoRestart (ms/cron) | ported | index.js timer |
| autoUptime / keepAlive | ported | নিজের URL ping |
| serverUptime (+socket.io) | equivalent | HTTP `/health` + socket-এর বদলে SSE `GET /uptime/<channelName>` (token env `UPTIME_SOCKET_TOKEN`, token ছাড়া fail-closed, max 20 client) |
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
| welcome canvas card | ✅ equivalent — `func/welcome-card.js` (sharp SVG 1200×630, avatar circular/initials fallback, caption+mention), config `events.welcomeCard.enable` opt-in default off (anti-ban), fail-এ text fallback |
| languages ar/hi/tl/vi + cmds/events sub-lang | ✅ ar/hi/tl/vi/en/bn (36 key, placeholder parity test); cmds/events sub-lang compat getLang command-এর নিজের langs পড়ে |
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

## Run 2026-12-11 03:30 (Asia/Dhaka)
- ✅ Welcome canvas card equivalent: `func/welcome-card.js` নতুন (নিজে লেখা, sharp SVG 1200×630 PNG, profile-picture avatar circular mask / privacy-তে initials fallback, XML escape + truncate, avatar fetch timeout 3s + 2MB cap)। Handler join-এ `events.welcomeCard.enable` (config.json-এ opt-in, default off — image send ভারী, anti-ban) থাকলে image+caption+mention, card fail হলে plain-text fallback। Antibans send caption-ও duplicate-guard-এ ধরে।
- Test: 40/40 pass (নতুন 1টা: PNG magic/dimension, escape, avatar+নষ্ট-buffer fallback, fetch privacy/size-cap null, handler image+caption+mention), syntax OK। Push/login হয়নি। বাকি বড় gap: ar/hi/tl/vi lang, native cmds বাড়ানো, utils-এর বাকি অংশ।

## GoatBot-Pro cmds/events সব আনা (2026-12-11)
- scripts/cmds: 164 file (162 command + 2 .eg.js skip), scripts/events: 7 file (6 event + 1 .eg.js) — EryXenX/GoatBot-Pro থেকে হুবহু।
- Load test: 162/162 command + 6/6 event load হয়, 0 error (`test/goat-load-all.test.js`, মোট suite 41/41 PASS)।
- Package যোগ: moment-timezone, cheerio, form-data, request, searchitunes, yt-search, qrcode, @napi-rs/canvas (canvas shim loader-এ, registerFont সহ)।
- Compat gap fix: global.GoatBot.config (full), configCommands, aliases, onEvent[], fcaApi, botID, global.language, client.dirConfig/dirConfigCommands।
- Assets: fonts (emoji font বাদে 14টা) + bgWeather.jpg `.b64` হিসেবে, load-এ decode হয়। Noto Emoji 5টা (~4.4MB) + NotoColorEmoji (~10.6MB) আনা হয়নি — কোনো command reference করে না।
- Facebook-only runtime (load হয়, চলবে না/আংশিক): getfbstate, setavt, post, pending, join (FB group), group_Emoji, videocall, suspend, protect/antichangeinfobox (nickname/color), আর graph.facebook.com avatar ব্যবহার করা balance/rank/leaderboard/pair/relation/wanted/jail/hack/fakechat/fbcover/pp/wish/tv/nokia/xray/blur/gcimg/amarbondhu/bondhu/allbox/setting/welcome — WhatsApp-এ FB avatar নাই বলে ওই অংশ fail করবে।

## Run 2026-12-11 04:30 (Asia/Dhaka)
- ✅ `languages/ar.lang`, `hi.lang`, `tl.lang`, `vi.lang` নতুন (নিজের অনুবাদ, en-এর 36 key হুবহু, placeholder parity) — drop-in `setlang` এখন এই code-গুলো accept করে (আগে file না থাকায় langNotFound দিত)।
- ✅ `func/lang.js` hardening: `normalizeLangCode` (ISO-ধাঁচের code ছাড়া reject — thread data থেকে path traversal আটকায়, en fallback), `availableLanguages()` export।
- Test: 42/42 pass (নতুন 1টা), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, utils-এর বাকি অংশ (drive ইত্যাদি impossible/throw), dashboard views, supervisor।

## Run 2026-12-11 05:30 (Asia/Dhaka)
- ✅ Supervisor: `func/supervisor.js` নতুন (নিজে লেখা) + `EryXenX.js` এখন আসল entry (`npm start`/Dockerfile) — child spawn, crash-এ exponential backoff (3s→60s cap) + restart budget (10min-এ 5টা, 60s stable run-এ reset), SIGINT/SIGTERM child-এ forward। Exit-code contract: 0=autoRestart, 79=listen-error restart, 78=fatal (401/403 logout/ban, pid-lock — restart হয় না, ban পাকা হওয়া ঠেকাতে), অন্য non-zero=crash।
- ✅ Dead config wired: `autoRestartWhenListenError` (autoReconnect off বা reconnect limit শেষ হলে process restart; false হলে fatal exit), `restartListen.delayAfterStopListening` (পরিকল্পিত restart ওই delay পর, reconnect budget খায় না)।
- Test: 47/47 pass (নতুন 5টা: decideRestart fatal/planned/budget/stable-reset, fake child দিয়ে loop, EryXenX import-এ spawn হয় না) + real child spawn smoke (exit 78 → থামে), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, utils-এর বাকি অংশ, dashboard views, database per-model controller, serverUptime socket, optionsWa.selfListenEvent।

## Run 2026-12-11 06:30 (Asia/Dhaka)
- ✅ Dead config wired: `database.autoSyncWhenStart` + `autoRefreshThreadInfoFirstTime` — নতুন `func/thread-sync.js` (নিজে লেখা): connection open-এ process-এ একবার `groupFetchAllParticipating` দিয়ে সব group-এর নাম/admin/participant threadsData-তে sync, participant user record না থাকলে তৈরি; message পাঠায় না। firstTimeOnly=true (default) হলে existing record ছোঁয় না, false হলে info refresh কিন্তু per-thread data/settings ও user exp/money অক্ষত। Default autoSync off, তাই আচরণ বদলায়নি।
- Test: 51/51 pass (নতুন 4টা: off-এ fetch হয় না, sync/admin/device-suffix, firstTimeOnly বনাম refresh, fetch-fail), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, utils-এর বাকি অংশ, dashboard views, database per-model controller, serverUptime socket, optionsWa.selfListenEvent।

## Run 2026-12-11 07:30 (Asia/Dhaka)
- ✅ Dead config wired: `optionsWa.selfListenEvent` (env `SELF_LISTEN_EVENT`, default true) — false হলে bot নিজে ঘটানো group add/remove (checkwarn kick/antileave re-add-এর পরের event) আর নিজের reaction (onReaction/reactUnsend) handler-এ ঢোকে না; অন্যের event আগের মতোই। Baileys `groups.update`-এ author থাকে না, তাই ওখানে gate সম্ভব না (code-এ note)।
- ✅ `serverUptime.socket.*` equivalent: socket.io package ছাড়া SSE channel `GET /uptime/<channelName>` (`event: <channel>` + uptime JSON, 30s interval), timing-safe token check (env `UPTIME_SOCKET_TOKEN` config verifyToken-এর ওপর জেতে), token না থাকলে fail-closed, channelName sanitize, max 20 client। Dashboard HTML-এ botName/prefix/db escape যোগ।
- Test: 54/54 pass (নতুন 3টা: selfListenEvent on/off দুই দিক, আসল local HTTP-তে SSE 401/stream/health, token-ছাড়া 404 + খারাপ channelName fallback), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, utils-এর বাকি অংশ, dashboard views, database per-model controller।

## Run 2026-12-11 08:30 (Asia/Dhaka)
- ✅ Drop-in command-দের destructure করা missing `global.utils` helper audit+implement (নিজে লেখা): `findUid` (WhatsApp নম্বর/wa.me/@mention/JID থেকে digits), `getExtFromUrl`, `removeHomeDir`, `log.dev/.error/.warn/.success`, `loading.*`, `getStreamsFromAttachment` (url stream; WhatsApp media attachment-এ `_wa` raw message রেখে Baileys `downloadMediaMessage` দিয়ে buffer), `uploadImgbb` (env `IMGBB_API_KEY`, `.env.example`-এ যোগ; key ছাড়া স্পষ্ট error)। মৃত/অজানা service (`uploadZippyshare`, `getPrboxx`, `GoatBotApis`) fake success না দিয়ে স্পষ্ট error।
- ✅ `global.db.allUserData/allThreadData/allGlobalData/allDashBoardData` live array view (assign করলে collection replace — migration command-এর আচরণ), `global.data.threadBanned/userBanned` Map record-এর `banned.status`-এর সাথে sync (allbox ban সত্যিই handler gate-এ কাজ করবে), legacy `global.GoatBot.Threads/Users` getData/setData/delData wrapper।
- ✅ `api.getThreadList` আর খালি [] না: INBOX-এ `groupFetchAllParticipating` থেকে আসল group list (adminIDs সহ), OTHER/PENDING WhatsApp-এ নাই বলে খালি।
- Test: 59/59 pass (নতুন 5টা), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, dashboard views, database per-model controller (blob KV-র ওপর live array view পর্যন্ত হয়েছে), quoted-message attachment download।

## Run 2026-12-11 09:30 (Asia/Dhaka)
- ✅ Quoted-message attachment download: `event.messageReply.attachments` আর খালি [] না — quoted image/video/audio/document/sticker attachment আসে, synthetic raw message `_wa`-তে থাকে বলে `getStreamsFromAttachment` quoted media-ও Baileys দিয়ে নামাতে পারে; quoted body caption-সহ। `func/utils.js`-এ `unwrapMessage` (ephemeral/viewOnce/documentWithCaption) + `extractAttachments`, `getQuoted`/`getMentioned` এখন যেকোনো sub-message-এর contextInfo (document/audio/sticker ইত্যাদি) পড়ে।
- Test: 63/63 pass (নতুন 4টা), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, dashboard views, database per-model controller।

## Run 2026-12-11 10:30 (Asia/Dhaka)
- ✅ Database per-model controller: GoatDataStore আর পুরো data এক blob (`goatbot/main`) হিসেবে লেখে না — প্রতিটা record backend-এ আলাদা (`goatbot_users/<id>`, `goatbot_threads/…`, `goatbot_global/…`, `goatbot_dashboard/…`), diff করে শুধু বদলানো record লেখা হয়, delete backend-এও যায়, সরাসরি mutate+save() ও ধরা পড়ে। পুরনো blob থাকলে প্রথম load-এ auto-migrate, তারপর per-record-ই authoritative। JSON file local backup হিসেবে থাকে।
- ✅ `threadModel/userModel/globalModel/dashBoardModel` আর context-এ null না (নিজে লেখা equivalent): find(filter)/findAll/findOne/create/update(id|filter, $set সহ)/bulkWrite(insertOne/updateOne+upsert/deleteOne/plain record)/delete; `global.db.*Model`-এও আছে।
- Test: 66/66 pass (নতুন 3টা: legacy migration+authoritative, diff-only write+delete+direct-mutate, model CRUD+context) + আসল sqlite backend দিয়ে per-record row/reload smoke, syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো, dashboard views, native Store (economy/group) এখনো blob।

- Pre-push hygiene (2026-12-11 10:47 Asia/Dhaka proactive check): `.gitignore`-এ `.bot.pid` আর `goatstore_dircache.json` যোগ (ওটাতে local absolute path আছে, push হলে Railway-তে goatstore ভুল path পড়তে পারে)। Token-pattern scan (npm_/ghp_/github_pat_) clean, session/data/.env আগেই ignored। Push-এর সময় এই দুটো file বাদ দিতে হবে।

## Run 2026-12-11 11:30 (Asia/Dhaka)
- ✅ Native Store per-record: economy/group data আর এক blob (`store/main`) না — `store_users/<jid>` + `store_groups/<jid>` আলাদা record, diff-only write, delete backend-এও যায়, direct mutate+flush ধরা পড়ে, পুরনো blob প্রথম load-এ auto-migrate তারপর per-record authoritative। JSON `db.json` local backup হিসেবে থাকে।
- ✅ Dashboard status view: token-protected `/` এখন আসল page (prefix/language/database/anti-ban/humanizer/warmup/uptime + পুরো command list), সব value HTML-escape, token body-তে ছাপা হয় না, `no-store`/`nosniff`/`X-Frame-Options: DENY` header। Register/login/verify-fbid flow আগের মতোই প্রযোজ্য না।
- Test: 70/70 pass (নতুন 4টা: store migration/authoritative, diff+delete+direct-mutate, আসল sqlite per-record row/reload, আসল local HTTP dashboard 401/view/escape) + syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds বাড়ানো (drop-in 162টাই মূল ভরসা)।

## Run 2026-12-11 12:30 (Asia/Dhaka)
- ✅ Native-override mechanism: handler-এ `config.nativeOverride` থাকা native command goat dispatch-এর আগে চলে (আগে native balance/help/kick ইত্যাদি drop-in-এর নিচে shadow হতো); handlerCheckData user/thread record তবু তৈরি হয়। Trade-off: override command message-এ goat onChat/onAnyEvent চলে না।
- ✅ FB-broken drop-in-এর WhatsApp equivalent native (নিজে লেখা, মোট native 13→18): `pp` (profilePictureUrl, mention/reply/নম্বর/group, privacy-তে text fallback), `uid`, `tid`, `groupinfo` (alias boxinfo/gcinfo, metadata+admin mention), `out` (alias leave, admin-only, `out confirm` ছাড়া leave হয় না, আগে reply তারপর groupLeave)। Handler reply-এর caption-ও এখন antiban duplicate-guard-এ ধরা পড়ে।
- Test: 75/75 pass (নতুন 5টা: override load/alias, handler-এ goat dispatch বাদ+record তৈরি বনাম /ping goat-এ, pp ছবি/privacy fallback, groupinfo, out confirm order), syntax OK। Push/login হয়নি। বাকি বড় gap: native cmds আরো বাড়ানো (setavt/groupimage/tagall ইত্যাদি সম্ভব), deadline 13:55।

## Run 2026-12-11 13:30 (Asia/Dhaka)
- ✅ Native command আরো 4টা (নিজে লেখা, মোট native 18→22): `tagall` (alias `tag`, role 1, সবাই mention, 512 cap+note), `setavt` (alias changeavt/setavatar, role 2 owner-only, quoted/caption ছবি → bot profile picture), `groupimage` (role 1, group ছবি, bot admin না হলে স্পষ্ট fail message), `groupname` (role 1, groupUpdateSubject, 100 অক্ষর limit)। Shared `func/set-picture.js` (quoted/own image resolve + download + updateProfilePicture, download injectable)।
- Test: 80/80 pass (নতুন 5টা), syntax OK। Push/login হয়নি। Deadline 13:55 — পরের run-এ final report + job disable (push ছাড়া)।

## Anti-suspend deep fix (2026-12-11, user: 2min-এ suspend)
- 🔍 Audit-এ পাওয়া red flag: (1) Baileys default `syncFullHistory=true` ছিল (আমরা set করিনি) — pairing-এর পর full history sync; (2) `cachedGroupMetadata` ছিল না — group-এ প্রতি send-এ participant fetch (Baileys FAQ: group rate-limit/ban-এর প্রধান কারণ), handler-ও প্রতি group message-এ `groupMetadata` call করত; (3) GoatBot `api.sendMessage` anti-ban পুরো bypass করত (162 command সরাসরি sock.sendMessage, delay/queue/guard ছাড়া); (4) autoseen default on — প্রতি message-এ instant blue tick; (5) `getMessage`/`msgRetryCounterCache` ছিল না — decrypt-retry loop ঝুঁকি; (6) pairing code retry 12×5s; (7) প্রতি reconnect-এ latest WA version fetch; (8) warmup cap 300/day প্রথম দিন থেকেই, pairing-এর পর quiet period ছিল না।
- ✅ Fix: `func/socket-config.js` (syncFullHistory/shouldSyncHistoryMessage off, markOnlineOnConnect off + unavailable presence, cachedGroupMetadata 5min TTL + update-এ invalidate, getMessage cache, persistent msgRetryCounterCache, status/newsletter ignore, maxMsgRetryCount 3), goat api send anti-ban queue দিয়ে + group-op guard + profile-pic/thread-list cache, autoseen default off, pairing retry 3×30s, version process-এ একবার fetch, disconnect classify (401/402/403/406 stop, বারবার 440 stop), নতুন pairing-এ 30min quiet period + 7-day warmup ramp (50→300/day), perGroup 15→10/min, minSendGap 1.5→2.5s।
- ⚠️ সৎ সীমা: datacenter IP + নতুন নম্বর + unofficial client — code দিয়ে পুরো ঠেকানো যায় না, 100% ban-free guarantee নাই। আসল login test হয়নি (account suspended)। Test 87/87 pass (নতুন 7টা)। Push হয়নি।
