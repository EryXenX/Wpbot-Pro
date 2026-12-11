# GoatBot-Pro → WhatsApp Bot: System Inventory

Status of every GoatBot-Pro (EryXenX/GoatBot-Pro) system:
**ported** = identical / same behavior, **equivalent** = built the WhatsApp way,
**impossible** = not possible on WhatsApp (with reason).

| GoatBot-Pro system | Status | Where in the WhatsApp bot |
|---|---|---|
| config.json (all fields) | ported | `config.json` + `func/config.js` loader, env override |
| configCommands.json (commandBanned, envGlobal/Commands/Events) | ported | `configCommands.json`, wired into handler + compat layer |
| prefix, nickNameBot | ported | config.json; setting nickname on profile optional (`applyNickNameToProfile`) |
| adminBot | ported | WhatsApp owner number list (env OWNER_NUMBERS override) |
| humanizer (delay/typing/cooldown/maxPerMinute) | ported+ | `func/antiban.js` — random delay with jitter |
| anti-ban (new, GoatBot did not have it this way) | equivalent | rate limit user/group/global, duplicate/broadcast guard, warmup, first-contact guard, send queue |
| noPrefix (admin without prefix) | ported | handler |
| adminOnly + ignoreCommand | ported | handler |
| whiteListMode / whiteListModeThread | ported | handler gate |
| antiInbox | ported | handler (commands off in inbox) |
| reactUnsend | ported | message delete on reaction |
| hideNotiMessage | ported | handler notification hide |
| logEvents | ported | message log on/off |
| language + languages/*.lang | ported | `languages/en.lang`, `bn.lang`, `func/lang.js` getLang %1 |
| languages/cmds/*.js, events/*.js (per-command lang) | equivalent | compat layer getLang reads from the command's own `langs` |
| database type sqlite/mongodb (+json) | ported | `database/database.js` — node:sqlite / real mongodb driver (env MONGODB_URI) / JSON |
| database controller usersData/threadsData/globalData/dashBoardData | ported | `bot/goatbot/data.js`, persisted to backend |
| bot/handler (onStart/onChat/onEvent/onReply/onReaction/onFirstChat, role, countDown, aliases) | ported | `bot/handler.js` + `bot/goatbot/` compat layer |
| bot/login/login.js (cookie/token/password/2FA) | equivalent | QR + pairing code, session persist (`session/`) |
| optionsFca.selfListen/selfListenEvent | ported | `optionsWa.selfListen` (default true — owner commands in groups) + `selfListenEvent` (false = bot-authored add/remove/reaction does not enter handler; groups.update has no author so no gate there) |
| optionsFca.updatePresence/listenTyping/autoMarkDelivery | equivalent | `optionsWa.updatePresence` (default false, anti-ban), autoMarkRead |
| autoReconnect / autoRestartWhenListenMqttError | equivalent | exponential backoff + jitter, max retries, **stop on 401/403** |
| restartListenMqtt | equivalent | `restartListen` (default off — reconnect storm ban risk) |
| autoRestart (ms/cron) | ported | index.js timer |
| autoUptime / keepAlive | ported | pings own URL |
| serverUptime (+socket.io) | equivalent | HTTP `/health` + SSE instead of socket `GET /uptime/<channelName>` (token env `UPTIME_SOCKET_TOKEN`, fail-closed without token, max 20 clients) |
| dashBoard (express, register/login/verifyfbid) | equivalent | token-protected status dashboard (`DASHBOARD_TOKEN` env); FB-verify flow not applicable |
| notiWhenListenMqttError (gmail/telegram/discord) | equivalent | telegram + discord webhook (env token); no gmail |
| autoLoadScripts | ported | scripts/cmds+events watch → reload |
| scripts/cmds (164) + scripts/events (7) | ported* | drop-in compat layer; Facebook-only API ones will not run (~38), canvas ones will need packages |
| timeZone | ported | used in autoRestart cron |
| facebookAccount (email/pass/2FA/proxy/userAgent/cookie refresh) | impossible | WhatsApp has no cookie/password login; proxy equivalent exists (`whatsappAccount.proxy`) |
| e2ee layer | impossible | WhatsApp itself is E2EE; no separate layer needed |
| credentials.gmailAccount / gRecaptcha | impossible | was for dashboard FB-verify; not needed on WhatsApp |
| autoRefreshFbstate / getFbstate / checkLiveCookie | impossible | fbstate/cookie does not exist on WhatsApp; session persist equivalent |
| thread color/emoji/nickname, changeAvatar, getAppState | impossible | not in WhatsApp API (no-op/error in compat layer) |
| logger/ (loading, logColor), func/ (colors, prism) | equivalent | pino logger |
| update.js / updater.js / restoreBackup.js | equivalent | none — git pull + keep session/data folder backup yourself |
| EryXenX.js / index.js entry, Dockerfile | equivalent | index.js + Dockerfile |

\* Earlier estimate: of 169 files ~111 should run, 38 Facebook-specific, 20 will need packages.

## ⚠️ Security note

The GoatBot-Pro repo's config.json contains real credentials (MongoDB URI, Gmail
client secret, reCAPTCHA secret) in public. None of them were copied into this
project — all secrets must be given via env. Those credentials should be
rotated, because anyone can take them from the public repo.

## Handler behavior audit (2026-12-11, based on GoatBot-Pro bot/handler/handlerEvents.js + handlerAction.js)

| Behavior | Status |
|---|---|
| prefix-only → `𝗛𝗲𝘆! I'm alive` exact template | ✅ handler + lang `handlerEvents.prefixOnly` |
| command not found → Levenshtein suggestion top 3 exact template | ✅ native + compat commands combined |
| user/thread banned, onlyAdminBox, adminOnly — exact template, in GoatBot order (before notFound) | ✅ |
| role 1/2 message exact (`onlyAdmin`/`onlyAdminBot2`), including onReply/onReaction variants | ✅ |
| countDown (default 1s) waiting message exact, timestamp after successful run | ✅ |
| errorOccurred 1–7 exact template (time, cmd, stack 5 lines) | ✅ |
| cannotFindCommand(Name) onReply/onReaction | ✅ |
| SyntaxError exact template | ✅ |
| onChat/onFirstChat role-object check, banned gate on handler-return | ✅ |
| onAnyEvent | ✅ (did not exist before, added) |
| onEvent group update (log:thread-name/description) | ✅ groups.update wiring |
| per-thread prefix/lang/hideNotiMessage/setRole/aliases | ✅ |
| analytics count (globalData) | ✅ |
| handlerCheckData: creates user/thread record on first message | ✅ |
| autoseen markAsRead | ✅ config `autoseen.enable` default true |
| reactUnsend | ✅ already existed |
| antiInbox silent, whiteList silent | ✅ |
| welcome/leave default | if native welcome setting is on; GoatBot's via scripts/events files (drop-in runs) |
| presence/typ/read_receipt hook | empty placeholder in GoatBot too — no equivalent on WhatsApp |
| E2EE thread special-case | impossible/not needed — WhatsApp itself is E2EE |
| scripts/events default: antileave/checkwarn/logsbot/autoUpdateInfoThread/welcome custom text+bot-added | ✅ in native handler (config `events.*` toggle) |
| welcome canvas card | ✅ equivalent — `func/welcome-card.js` (sharp SVG 1200×630, avatar circular/initials fallback, caption+mention), config `events.welcomeCard.enable` opt-in default off (anti-ban), text fallback on fail |
| languages ar/hi/tl/vi + cmds/events sub-lang | ✅ ar/hi/tl/vi/en/bn (36 keys, placeholder parity test); cmds/events sub-lang compat getLang reads command's own langs |
| scripts/cmds 163 native equivalents | ❌ native 13; the rest will run in drop-in compat (except FB-only) |

## System audit (config/index/dashboard/database/utils) — 2026-12-11

- 🔴 Fixed: index.js `pino` import was missing (would crash on start) → import added.
- Fixed: `bot/custom.js` hook (loaded on start), `.bot.pid` double-instance lock, daily backup creation (`data/backup-<date>-db.json` + goatbot-data) + restoreBackup restores both, keepAlive `RENDER_EXTERNAL_HOSTNAME`, autoUptime env URL (API_SERVER_EXTERNAL/REPL_*), configCommands `envGlobal.goatbotApikey/weatherApiKey` placeholder.
- Partial/No (honest): no supervisor child-spawn/restart-budget (depends on pid lock + host restart), `EryXenX.js` stub (bootstrap in index.js), most of `utils.js` GoatBot 30k library missing (compat global.utils only getPrefix/log/splitPage, drive throws), no dashboard register/login/verifyfbid/views (token status equivalent), no database per-model controller (blob KV persist), no `func/colors|prism` and logger loading/logColor, updater does not apply (update.js does git pull), dead config keys: dashBoard.expireVerifyCode, serverUptime.socket.*, database.autoSyncWhenStart/autoRefreshThreadInfoFirstTime/uriMongodb (URI env-only), autoLoadScripts.ignoreCmds/ignoreEvents, autoReloginWhenChangeAccount, autoRestartWhenListenError, optionsWa.autoMarkRead/selfListenEvent, restartListen.delayAfterStopListening, logEvents sub-keys, notiWhenListenError config token values (env-only).
- Audit limit: due to GitHub connector 429, bot/login/*, dashboard sub-files, database controller/models, logger/*, updater.js upstream content was not read — judged based on name/size/config-key, behavior unverified.

## Run 2026-12-11 02:30 (Asia/Dhaka)
- ✅ `func/goat-utils.js` new: global.utils expansion (getTime with timeZone, convertTime, randomString/Number, removeVietnameseTones, isURL, formatNumber, sleep, escapeRegex, getStreamFromURL/downloadFile, splitPage) — self-written equivalent, not upstream copy.
- ✅ Dead config wired: `autoLoadScripts.ignoreCmds/ignoreEvents` (filename or command name, string/array), `optionsWa.autoMarkRead` (alternative to autoseen), `logEvents` sub-key gate (message/event/message_reaction + disableAll).
- ✅ Bug fix: `goat.load()` clears commands/eventCommands on reload — deleted/ignored commands no longer remain.
- Test: 39/39 pass (3 new), syntax OK. No push/login. Remaining big gaps: welcome canvas card, ar/hi/tl/vi lang, expanding native cmds, rest of utils (drive etc. impossible/throw).

## Run 2026-12-11 03:30 (Asia/Dhaka)
- ✅ Welcome canvas card equivalent: `func/welcome-card.js` new (self-written, sharp SVG 1200×630 PNG, profile-picture avatar circular mask / initials fallback on privacy, XML escape + truncate, avatar fetch timeout 3s + 2MB cap). On handler join, if `events.welcomeCard.enable` is set (opt-in in config.json, default off — image send is heavy, anti-ban), image+caption+mention, plain-text fallback if card fails. Antibans send caption also caught by duplicate-guard.
- Test: 40/40 pass (1 new: PNG magic/dimension, escape, avatar+corrupt-buffer fallback, fetch privacy/size-cap null, handler image+caption+mention), syntax OK. No push/login. Remaining big gaps: ar/hi/tl/vi lang, expanding native cmds, rest of utils.

## Bringing in all GoatBot-Pro cmds/events (2026-12-11)
- scripts/cmds: 164 files (162 commands + 2 .eg.js skipped), scripts/events: 7 files (6 events + 1 .eg.js) — verbatim from EryXenX/GoatBot-Pro.
- Load test: 162/162 commands + 6/6 events load, 0 errors (`test/goat-load-all.test.js`, total suite 41/41 PASS).
- Packages added: moment-timezone, cheerio, form-data, request, searchitunes, yt-search, qrcode, @napi-rs/canvas (canvas shim in loader, with registerFont).
- Compat gap fix: global.GoatBot.config (full), configCommands, aliases, onEvent[], fcaApi, botID, global.language, client.dirConfig/dirConfigCommands.
- Assets: fonts (14 excluding emoji fonts) + bgWeather.jpg as `.b64`, decoded on load. Noto Emoji 5 (~4.4MB) + NotoColorEmoji (~10.6MB) not brought in — no command references them.
- Facebook-only runtime (loads, will not run/partial): getfbstate, setavt, post, pending, join (FB group), group_Emoji, videocall, suspend, protect/antichangeinfobox (nickname/color), and balance/rank/leaderboard/pair/relation/wanted/jail/hack/fakechat/fbcover/pp/wish/tv/nokia/xray/blur/gcimg/amarbondhu/bondhu/allbox/setting/welcome which use graph.facebook.com avatar — that part will fail because WhatsApp has no FB avatar.

## Run 2026-12-11 04:30 (Asia/Dhaka)
- ✅ `languages/ar.lang`, `hi.lang`, `tl.lang`, `vi.lang` new (own translations, en's 36 keys verbatim, placeholder parity) — drop-in `setlang` now accepts these codes (previously gave langNotFound because files did not exist).
- ✅ `func/lang.js` hardening: `normalizeLangCode` (rejects anything except ISO-style codes — blocks path traversal from thread data, en fallback), `availableLanguages()` export.
- Test: 42/42 pass (1 new), syntax OK. No push/login. Remaining big gaps: expanding native cmds, rest of utils (drive etc. impossible/throw), dashboard views, supervisor.

## Run 2026-12-11 05:30 (Asia/Dhaka)
- ✅ Supervisor: `func/supervisor.js` new (self-written) + `EryXenX.js` is now the real entry (`npm start`/Dockerfile) — child spawn, exponential backoff on crash (3s→60s cap) + restart budget (5 in 10min, reset on 60s stable run), SIGINT/SIGTERM forwarded to child. Exit-code contract: 0=autoRestart, 79=listen-error restart, 78=fatal (401/403 logout/ban, pid-lock — no restart, to prevent making the ban permanent), other non-zero=crash.
- ✅ Dead config wired: `autoRestartWhenListenError` (process restart if autoReconnect off or reconnect limit reached; fatal exit if false), `restartListen.delayAfterStopListening` (planned restart after that delay, does not consume reconnect budget).
- Test: 47/47 pass (5 new: decideRestart fatal/planned/budget/stable-reset, loop with fake child, no spawn on EryXenX import) + real child spawn smoke (exit 78 → stops), syntax OK. No push/login. Remaining big gaps: expanding native cmds, rest of utils, dashboard views, database per-model controller, serverUptime socket, optionsWa.selfListenEvent.

## Run 2026-12-11 06:30 (Asia/Dhaka)
- ✅ Dead config wired: `database.autoSyncWhenStart` + `autoRefreshThreadInfoFirstTime` — new `func/thread-sync.js` (self-written): on connection open, once per process, syncs all groups' name/admin/participants into threadsData via `groupFetchAllParticipating`, creates participant user records if missing; sends no messages. If firstTimeOnly=true (default), existing records are untouched; if false, info is refreshed but per-thread data/settings and user exp/money remain intact. Default autoSync off, so behavior unchanged.
- Test: 51/51 pass (4 new: no fetch when off, sync/admin/device-suffix, firstTimeOnly vs refresh, fetch-fail), syntax OK. No push/login. Remaining big gaps: expanding native cmds, rest of utils, dashboard views, database per-model controller, serverUptime socket, optionsWa.selfListenEvent.

## Run 2026-12-11 07:30 (Asia/Dhaka)
- ✅ Dead config wired: `optionsWa.selfListenEvent` (env `SELF_LISTEN_EVENT`, default true) — if false, bot-caused group add/remove (events after checkwarn kick/antileave re-add) and its own reactions (onReaction/reactUnsend) do not enter handler; others' events as before. Baileys `groups.update` has no author, so gate not possible there (note in code).
- ✅ `serverUptime.socket.*` equivalent: SSE channel `GET /uptime/<channelName>` without socket.io package (`event: <channel>` + uptime JSON, 30s interval), timing-safe token check (env `UPTIME_SOCKET_TOKEN` wins over config verifyToken), fail-closed if no token, channelName sanitize, max 20 clients. Dashboard HTML botName/prefix/db escape added.
- Test: 54/54 pass (3 new: selfListenEvent on/off both directions, SSE 401/stream/health on real local HTTP, 404 without token + bad channelName fallback), syntax OK. No push/login. Remaining big gaps: expanding native cmds, rest of utils, dashboard views, database per-model controller.

## Run 2026-12-11 08:30 (Asia/Dhaka)
- ✅ Audit+implement missing `global.utils` helpers destructured by drop-in commands (self-written): `findUid` (digits from WhatsApp number/wa.me/@mention/JID), `getExtFromUrl`, `removeHomeDir`, `log.dev/.error/.warn/.success`, `loading.*`, `getStreamsFromAttachment` (url stream; for WhatsApp media attachments keeps `_wa` raw message and buffers via Baileys `downloadMediaMessage`), `uploadImgbb` (env `IMGBB_API_KEY`, added to `.env.example`; clear error without key). Dead/unknown services (`uploadZippyshare`, `getPrboxx`, `GoatBotApis`) give clear error instead of fake success.
- ✅ `global.db.allUserData/allThreadData/allGlobalData/allDashBoardData` live array view (assigning replaces collection — migration command behavior), `global.data.threadBanned/userBanned` Map synced with record's `banned.status` (allbox ban will truly work in handler gate), legacy `global.GoatBot.Threads/Users` getData/setData/delData wrapper.
- ✅ `api.getThreadList` no longer empty []: real group list from `groupFetchAllParticipating` for INBOX (with adminIDs), empty for OTHER/PENDING as they do not exist on WhatsApp.
- Test: 59/59 pass (5 new), syntax OK. No push/login. Remaining big gaps: expanding native cmds, dashboard views, database per-model controller (done up to live array view over blob KV), quoted-message attachment download.

## Run 2026-12-11 09:30 (Asia/Dhaka)
- ✅ Quoted-message attachment download: `event.messageReply.attachments` no longer empty [] — quoted image/video/audio/document/sticker attachments arrive, synthetic raw message stays in `_wa` so `getStreamsFromAttachment` can download quoted media via Baileys too; quoted body with caption. `unwrapMessage` in `func/utils.js` (ephemeral/viewOnce/documentWithCaption) + `extractAttachments`, `getQuoted`/`getMentioned` now read contextInfo of any sub-message (document/audio/sticker etc.).
- Test: 63/63 pass (4 new), syntax OK. No push/login. Remaining big gaps: expanding native cmds, dashboard views, database per-model controller.

## Run 2026-12-11 10:30 (Asia/Dhaka)
- ✅ Database per-model controller: GoatDataStore no longer writes all data as one blob (`goatbot/main`) — each record separate in backend (`goatbot_users/<id>`, `goatbot_threads/…`, `goatbot_global/…`, `goatbot_dashboard/…`), diffs and writes only changed records, deletes propagate to backend, direct mutate+save() also caught. If old blob exists, auto-migrate on first load, then per-record is authoritative. JSON file remains as local backup.
- ✅ `threadModel/userModel/globalModel/dashBoardModel` no longer null in context (self-written equivalent): find(filter)/findAll/findOne/create/update(id|filter, with $set)/bulkWrite(insertOne/updateOne+upsert/deleteOne/plain record)/delete; also in `global.db.*Model`.
- Test: 66/66 pass (3 new: legacy migration+authoritative, diff-only write+delete+direct-mutate, model CRUD+context) + per-record row/reload smoke with real sqlite backend, syntax OK. No push/login. Remaining big gaps: expanding native cmds, dashboard views, native Store (economy/group) still blob.

- Pre-push hygiene (2026-12-11 10:47 Asia/Dhaka proactive check): added `.bot.pid` and `goatstore_dircache.json` to `.gitignore` (the latter contains local absolute paths; if pushed, goatstore on Railway could read wrong paths). Token-pattern scan (npm_/ghp_/github_pat_) clean, session/data/.env already ignored. These two files must be excluded when pushing.

## Run 2026-12-11 11:30 (Asia/Dhaka)
- ✅ Native Store per-record: economy/group data no longer one blob (`store/main`) — `store_users/<jid>` + `store_groups/<jid>` separate records, diff-only write, deletes propagate to backend, direct mutate+flush caught, old blob auto-migrates on first load then per-record authoritative. JSON `db.json` remains as local backup.
- ✅ Dashboard status view: token-protected `/` is now a real page (prefix/language/database/anti-ban/humanizer/warmup/uptime + full command list), all values HTML-escaped, token not printed in body, `no-store`/`nosniff`/`X-Frame-Options: DENY` headers. Register/login/verify-fbid flow still not applicable as before.
- Test: 70/70 pass (4 new: store migration/authoritative, diff+delete+direct-mutate, real sqlite per-record row/reload, real local HTTP dashboard 401/view/escape) + syntax OK. No push/login. Remaining big gap: expanding native cmds (drop-in 162 are the main reliance).

## Run 2026-12-11 12:30 (Asia/Dhaka)
- ✅ Native-override mechanism: native commands with `config.nativeOverride` in handler run before goat dispatch (previously native balance/help/kick etc. were shadowed under drop-ins); handlerCheckData user/thread record still created. Trade-off: goat onChat/onAnyEvent does not run on override command messages.
- ✅ WhatsApp equivalent natives for FB-broken drop-ins (self-written, total native 13→18): `pp` (profilePictureUrl, mention/reply/number/group, text fallback on privacy), `uid`, `tid`, `groupinfo` (alias boxinfo/gcinfo, metadata+admin mention), `out` (alias leave, admin-only, no leave without `out confirm`, reply first then groupLeave). Handler reply caption now also caught by antiban duplicate-guard.
- Test: 75/75 pass (5 new: override load/alias, goat dispatch skipped in handler+record created vs /ping to goat, pp image/privacy fallback, groupinfo, out confirm order), syntax OK. No push/login. Remaining big gap: expanding native cmds further (setavt/groupimage/tagall etc. possible), deadline 13:55.

## Run 2026-12-11 13:30 (Asia/Dhaka)
- ✅ 4 more native commands (self-written, total native 18→22): `tagall` (alias `tag`, role 1, mentions everyone, 512 cap+note), `setavt` (alias changeavt/setavatar, role 2 owner-only, quoted/caption image → bot profile picture), `groupimage` (role 1, group image, clear fail message if bot is not admin), `groupname` (role 1, groupUpdateSubject, 100 character limit). Shared `func/set-picture.js` (quoted/own image resolve + download + updateProfilePicture, download injectable).
- Test: 80/80 pass (5 new), syntax OK. No push/login. Deadline 13:55 — final report + job disable in next run (without push).

## Anti-suspend deep fix (2026-12-11, user: suspended in 2min)
- 🔍 Red flags found in audit: (1) Baileys default `syncFullHistory=true` was on (we had not set it) — full history sync after pairing; (2) no `cachedGroupMetadata` — participant fetch on every group send (Baileys FAQ: main cause of group rate-limit/ban), handler also called `groupMetadata` on every group message; (3) GoatBot `api.sendMessage` fully bypassed anti-ban (162 commands directly sock.sendMessage, without delay/queue/guard); (4) autoseen default on — instant blue tick on every message; (5) no `getMessage`/`msgRetryCounterCache` — decrypt-retry loop risk; (6) pairing code retry 12×5s; (7) latest WA version fetch on every reconnect; (8) warmup cap 300/day from day one, no quiet period after pairing.
- ✅ Fix: `func/socket-config.js` (syncFullHistory/shouldSyncHistoryMessage off, markOnlineOnConnect off + unavailable presence, cachedGroupMetadata 5min TTL + invalidate on update, getMessage cache, persistent msgRetryCounterCache, status/newsletter ignore, maxMsgRetryCount 3), goat api send via anti-ban queue + group-op guard + profile-pic/thread-list cache, autoseen default off, pairing retry 3×30s, version fetched once per process, disconnect classify (401/402/403/406 stop, repeated 440 stop), quiet period on new pairing (default now 0 = replies immediately, user order 2026-12-11) + 7-day warmup ramp (50→300/day), perGroup 15→10/min, minSendGap 1.5→2.5s.
- ⚠️ Honest limit: datacenter IP + new number + unofficial client — cannot be fully prevented by code, no 100% ban-free guarantee. No real login test done (account suspended). Test 87/87 pass (7 new). Not pushed.

## Handler live-bug fix (2026-12-11 evening)
- Quoted replies: api.sendMessage passed synthetic `{quoted:{key}}` (no message) -> Baileys generateWAMessageFromContent crash, /tv + error replies silent. Now real WAMessage from msgStore/messageCache only, invalid quoted omitted, sendQuotedSafe fallback retry without quoted on all reply paths (api, native handler, help GIF, sticker).
- /imgbb: attachment.url is null on WhatsApp -> "Invalid URL". Now downloads quoted photo via Baileys downloadMediaMessage (global.utils.getStreamsFromAttachment _wa), base64 upload, visible error with reason.
- /unsend: LID sender mismatch + sent key not registered. Now messageReply.fromMe (own number/LID/sentIds), delete key constructed {remoteJid,id,fromMe:true,participant:own LID in group}, only bot's own messages, awaited with visible error. Native sends register keyStore/msgStore.
- reactUnsend (config enable, emojis 😡🤬, onlyAdmin): reactor LID/fromMe/ownerAlt check, only bot's own target, normalized delete key.
- Handler checklist vs GoatBot-Pro handlerEvents/handlerAction: prefix-only alive, not-found suggestion, banned/adminOnly/onlyAdminBox, role+variants, countDown, errorOccurred templates, cannotFindCommand(Name), SyntaxError, onAnyEvent/onFirstChat/onChat/onReply/onReaction/onEvent, per-thread prefix/lang/hideNoti/setRole/aliases, analytics, checkData create, autoseen, antiInbox/whiteList, mentions (contextInfo), messageReply body/attachments/fromMe, participantIDs from group cache. Simulated: onChat/onReply/onReaction/mentions/quoted-photo all fired. FB-only: presence/typ/read_receipt hooks, E2EE special-case (WhatsApp native).
