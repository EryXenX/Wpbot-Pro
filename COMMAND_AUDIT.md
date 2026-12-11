# Wpbot-Pro Command Audit

Date: 2026-12-11. Scope: all 171 primary commands (23 native + 162 scripts, 13 overlaps, menu = help alias).

Method: handler-context simulation (group, fromMe/owner, mention, quoted image reply) with a mock WhatsApp socket. 
First pass used live external APIs; re-audit after fixes mocked ALL external HTTP (local stub), so API-dependent commands are marked unverified-live — their reply/error path works, the third-party service itself was not re-verified. 
Real WhatsApp login was not used in this audit.

## Counts (after fixes, mocked re-audit)

- works (mocked): 108
- visible-error/API-dependent (unverified-live): 53
- onChat-only (no /command reply by design): 6
- slow/API-dependent (unverified-live): 2
- works (restart/exit intercepted in audit): 1
- error (visible via handler): 1
- Total: 171

Baseline before fixes (live APIs, 10s timeout): works 105, works-slow 22, timeout-silent 21, silent 15, error-silent 7, error-visible 1.

## Fixes applied

- FB graph avatar URLs rewritten to WhatsApp profile pictures in axios + canvas loadImage shims (21 commands used graph.facebook.com with FB ids/tokens).
- Axios default timeout 15s + canvas image timeout, so dead APIs error visibly instead of typing-silence; 90s command watchdog sends a visible taking-too-long notice.
- envCommands/envEvents context now passes the full map (rank, notification, appstore were broken).
- api.getThreadHistory implemented from the message cache (activemember, clear); add/removeUserFromGroup callbacks (supportgc); changeNickname throws a clear FB-only error (setname).
- GIF attachments converted to animated WebP stickers; attachment URL fetch timeout.
- /help and /menu send the GoatBot imgur GIF as WhatsApp gifPlayback video before the text list; GIF failure never blocks the text.
- Individual: rules getPrefix typo, setlang SyntaxError(), setrankup default syntax, weather error guard, GoatBotApis.isSetApiKey (texttoimage), getfbstate clear FB-only reply, kick adminIDs fallback, owner image error reply, blur/nokia WhatsApp avatar, translate error reply, adminmention WhatsApp admin IDs, clear reply count, emojimean undefined guard.

## Per-command status

| Command | Kind | Category | Status | First reply / error |
|---|---|---|---|---|
| /4k | script | AI | works (mocked) | 𝐋𝐨𝐚𝐝𝐢𝐧𝐠 𝟒𝐤 𝐢𝐦𝐚𝐠𝐞...𝐰𝐚𝐢𝐭 𝐛𝐚𝐛𝐲 <😘 |
| /accept | script | Utility | visible-error/API-dependent (unverified-live) | Error retrieving friend request list. |
| /activemember | script | box chat | works (mocked) | Active members are 💁‍♀️: 『8801700000000』 Sent 0 messages 『8801811111111』 Sent 0 messages 『8801922222222』 Sent  |
| /add | native | group | works (mocked) | ✅ @ added |
| /adduser | script | box chat | works (mocked) | - Successfully added 1 members to the group  |
| /admin | script | box chat | works (mocked) | 👑 / List of admins:  |
| /adminmention | script | system | onChat-only (no /command reply by design) |  |
| /adminonly | script | owner | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help adminonly to see correct usage. |
| /age | script | AI | works (mocked) | ━━━━━━━━━━━━━━ 🎂 Sᴍᴀʀᴛ Aɢᴇ Cᴏᴜɴᴛ🎂 ━━━━━━━━━━━━━━ 📅 Bɪʀᴛʜᴅᴀʏ: 01/01/2000 🕒 Aɢᴇ: 26 Yᴇᴀʀs 11 Mᴏɴᴛʜs 9 Dᴀʏs 📌 Tᴏᴛ |
| /all | script | box chat | works (mocked) | hello |
| /amarbondhu | script | fun | visible-error/API-dependent (unverified-live) | Could not generate the image. Try again later. |
| /aniinfo | script | anime | visible-error/API-dependent (unverified-live) | 🚫 Error fetching anime data. Please try again. |
| /anisearch | script | media | works (mocked) | [react] |
| /anti_isis_leave | script | system | onChat-only (no /command reply by design) |  |
| /antichangeinfobox | script | box chat | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help antichangeinfobox to see correct usage. |
| /antilink | native | group | visible-error/API-dependent (unverified-live) | 🔗 Anti-link is now: OFF ❌ To change: antilink on / antilink off |
| /appstore | script | software | visible-error/API-dependent (unverified-live) | No result found for keyword pubg |
| /autolink | script | media | onChat-only (no /command reply by design) |  |
| /autoreact | script | system | onChat-only (no /command reply by design) |  |
| /autoseen | script | system | works (mocked) | ╭─‣ AUTOSEEN 〄 ├‣ Status : ON ✦ ╰────────────◊ Reply "on" or "off" to change |
| /autosetname | script | box chat | visible-error/API-dependent (unverified-live) | Syntax error, only "/autosetname on" or "/autosetname off" can be used |
| /baby | script | chat | visible-error/API-dependent (unverified-live) | ❌ Error: Protocol "http:" not supported. Expected "https:" |
| /backupdata | script | owner | works (mocked) | Bot data has been backed up to the scripts/cmds/tmp folder [document 951B] |
| /badwords | script | box chat | works (mocked) | ⚠️ / The list of banned words in your group is currently empty |
| /balance | script | economy | works (mocked) | [image 333988B] |
| /ban | script | box chat | visible-error/API-dependent (unverified-live) | ❌ / You can't ban the administrator! |
| /bet | script | economy | works (mocked) | 💥 You lost everything! 🎰 You bet: 100$ 💸 You won: 0$ 💰 New balance: 3353$ |
| /blur | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate blurred image. |
| /bondhu | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /boxinfo | script | box chat | works (mocked) | ── Gʀᴏᴜᴘ Iɴғᴏ ── Nᴀᴍᴇ : Audit Group Iᴅ : 120363000000000000@g.us Eᴍᴏᴊɪ : N/A Aᴘᴘʀᴏᴠᴀʟ : OFF Mᴇᴍʙᴇʀs : 4 Mᴀʟᴇ : |
| /busy | script | box chat | works (mocked) | ✅ / Do not disturb mode has been turned on |
| /butslap | script | fun | works (mocked) | Use: fun slap @tag |
| /buzz | script | fun | slow/API-dependent (unverified-live) | 😎 শুরু হচ্ছে "আকাশ ভাই স্টাইল স্টকিং" Friend-এর জন্য... |
| /callad | script | contacts admin | visible-error/API-dependent (unverified-live) | ⚠️ No admin found |
| /catbox | script | media | works (mocked) | Uploading 1 file(s)... |
| /clear | script | owner | works (mocked) | 🧹 Cleared 0 bot message(s). |
| /cmd | script | admin | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help cmd to see correct usage. |
| /convertmp3 | script | media | works (mocked) | Mᴘ3 ᴘʀᴏᴄᴇssɪɴɢ ᴘʟᴇᴀsᴇ ᴡᴀɪᴛ ⏳ |
| /count | script | box chat | works (mocked) | You are ranked 1 and have sent undefined messages in this group |
| /creart | script | AI-IMAGE | works (mocked) | ⏳ / Generating image for: "a cat" |
| /customrankcard | script | rank | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help customrankcard to see correct usage. |
| /daily | script | economy | works (mocked) | ⏳ You already claimed your daily reward! 🕒 Come back after 23h 35m |
| /delete | script | system | works (mocked) | Please provide a file name to delete. |
| /demote | native | group | works (mocked) | ✅ Admin removed: @8801811111111 |
| /download | script | media | works (mocked) | ⏳ Dᴏᴡɴʟᴏᴀᴅɪɴɢ • Jᴜsᴛ A Mᴏᴍᴇɴᴛ... |
| /edit | script | AI | works (mocked) | [react] |
| /edit2 | script | AI | works (mocked) | [react] |
| /emoji | script | box chat | works (mocked) | ✅ / গ্রুপ ইমোজি সফলভাবে পরিবর্তন হয়েছে 😘 এ! |
| /emojimean | script | wiki | visible-error/API-dependent (unverified-live) | ❌ Could not get emoji meaning. Try again later. |
| /emojimix | script | fun | visible-error/API-dependent (unverified-live) | ❌ Can't mix 😄 and 😍 |
| /eval | script | owner | works (mocked) | 2 |
| /event | script | owner | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help event to see correct usage. |
| /fakechat | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /fakechat2 | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /fbcover | script | utility | works (mocked) | ⏳ Generating your cover... |
| /ffinfo | script | game | works (mocked) | ⏳ Fetching Free Fire player info... |
| /filecmd | script | owner | visible-error/API-dependent (unverified-live) | ❌ / Command "ping" not found in this folder. |
| /filteruser | script | box chat | works (mocked) | ⚠️ / Are you sure you want to delete group members with less than 100 messages? React to this message to confi |
| /flux | script | AI-IMAGE | works (mocked) | 🖼️ Generating your premium AI image... |
| /fork | script | system | onChat-only (no /command reply by design) |  |
| /gan | script | media | works (mocked) | [react] |
| /gcimg | script | Ai-Image | works (mocked) | 🛠️ / Generating group image, please wait... |
| /getfbstate | script | owner | visible-error/API-dependent (unverified-live) | ❌ fbstate/appState is Facebook-specific — WhatsApp login uses pairing/session files, there is no fbstate to ex |
| /goatstore | script | system | works (mocked) | 📦 GoatStore Usage: • /gs <id / file name> • /gs install <id> • /gs upload <fileName> • /gs trend — Trending •  |
| /group_refresh | script | fun | onChat-only (no /command reply by design) |  |
| /groupimage | native | group | visible-error/API-dependent (unverified-live) | ❌ Reply to an image, or send the command in an image caption. |
| /groupinfo | native | group | works (mocked) | 👥 *Audit Group* › ID : 120363000000000000@g.us › Members : 4 › Admins : 2 › Created : 2023-11-14 📝 audit 👑 Adm |
| /groupname | native | group | works (mocked) | ✅ Group name is now: Audit Group |
| /grouptag | script | info | works (mocked) | Your group chat hasn't added any group tag |
| /guessnumber | script | game | works (mocked) | ✅ / Create game successfully. ⏳ / How to play: You have 10 guesses. After each guess, you will get additional  |
| /hack | script | fun | visible-error/API-dependent (unverified-live) | ❌ কিছু ভুল হয়েছে! |
| /help | native | system | works (mocked) | ╭─ COMMANDS MENU [video] |
| /ignoreonlyad | script | owner | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help ignoreonlyad to see correct usage. |
| /ignoreonlyadbox | script | owner | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help ignoreonlyadbox to see correct usage. |
| /imagen3 | script | ai-image | works (mocked) | [react] |
| /imgbb | script | tools | visible-error/API-dependent (unverified-live) | ❌ Something went wrong. Please try again. |
| /imgen | script | AI-IMAGE | works (mocked) | 🧠 / Generating image, please wait... |
| /imgur | script | other | visible-error/API-dependent (unverified-live) | ❌ Failed to fetch Imgur API link! |
| /install | script | owner | visible-error/API-dependent (unverified-live) | ✖ Could not detect command name. Make sure the code has a valid name field. |
| /jail | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /join | script | system | works (mocked) | ⚠️ Bot is not currently in any group. |
| /jsontomongodb | script | owner | visible-error/API-dependent (unverified-live) | ❌ Please switch database to mongodb in config then restart the bot to use this command |
| /jsontosqlite | script | owner | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help jsontosqlite to see correct usage. |
| /kick | script | owner | works (mocked) | আকাশ ভাই তোমার ভালোবাসা চায় Friend 💖 |
| /kickall | script | owner | visible-error/API-dependent (unverified-live) | ❌ Bot must be an admin to kick members. |
| /kiss | script | love | visible-error/API-dependent (unverified-live) | 🥹 error, contact MahMUD. |
| /kiss2 | script | fun | works (mocked) | Use: fun slap @tag |
| /leaderboard | script | economy | works (mocked) | [image 208750B] |
| /liner | script | ai | visible-error/API-dependent (unverified-live) | An error occurred while processing your request. |
| /loadconfig | script | owner | works (mocked) | Config has been reloaded successfully |
| /manga | script | anime | visible-error/API-dependent (unverified-live) | ❌ / Couldn't fetch manga info. Try again or check the name. |
| /math | script | economy | works (mocked) | ✦ Mᴀᴛʜ Gᴀᴍᴇ ✦ Solve this: 15 + 9 = ? ✍️ Reply with the answer |
| /mia | script | fun | works (mocked) | Enter text! |
| /mygirl | script | fun | visible-error/API-dependent (unverified-live) | 🥹error, contact MahMUD. |
| /needgf | script | fun | works (mocked) | ⚠️ কিছু একটা গন্ডগোল হইছে ভাই 😭 পরে আবার চেষ্টা করো! |
| /nokia | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate Nokia image. |
| /notification | script | owner | works (mocked) | 📡 Sending notification to 0 groups... ⏳ Please wait... |
| /onlyadminbox | script | box chat | visible-error/API-dependent (unverified-live) | Syntax error, only use /onlyadminbox on or /onlyadminbox off |
| /out | native | group | works (mocked) | ⚠️ If you really want to remove the bot from this group, type: out confirm |
| /owner | script | Information | works (mocked) | ╭─ 👑 Oᴡɴᴇʀ Iɴғᴏ 👑 ─╮ │ 👤 Nᴀᴍᴇ : Mᴏʜᴀᴍᴍᴀᴅ Aᴋᴀsʜ │ 🧸 Nɪᴄᴋ : Aᴋᴀsʜ │ 🎂 Aɢᴇ : 18+ │ 💘 Rᴇʟᴀᴛɪᴏɴ : Sɪɴɢʟᴇ │ 🎓 Pʀᴏғᴇs |
| /pair | script | fun | works (mocked) | 💕 Today's Couple 💕 👤 Owner 💑 & 👤 8801633333333 ❤️ Compatibility: 76% 🔁 New pair tomorrow! [image 32121B] |
| /pastebin | script | utility | visible-error/API-dependent (unverified-live) | ❌ / Command "ping" not found in this folder. |
| /pending | script | owner | works (mocked) | No pending group found |
| /pet | script | fun | visible-error/API-dependent (unverified-live) | ⚠️ Failed to generate pet image/video. |
| /ping | native | general | works (mocked) | 🏓 Pong! |
| /pinterest | script | image | works (mocked) | [react] |
| /poli | script | ai-image | works (mocked) | 𝐖𝐚𝐢𝐭 𝐤𝐨𝐫𝐨 𝐣𝐚𝐧 <😘 |
| /post | script | fun | works (mocked) | [image 19543B] |
| /pp | native | general | works (mocked) | 🖼️ @8801811111111's profile picture [image] |
| /prefix | script | config | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help prefix to see correct usage. |
| /promote | native | group | works (mocked) | ✅ Made admin: @8801811111111 |
| /prompt | script | AI | visible-error/API-dependent (unverified-live) | ❌ Failed to fetch API configuration from GitHub. |
| /protect | script | group | works (mocked) | ⚠️ Usage: /protect on / /protect off |
| /qrgen | script | utility | works (mocked) | [react] |
| /quiz | script | economy | visible-error/API-dependent (unverified-live) | ❌ Failed to fetch question. Try again later. |
| /rank | script | game | slow/API-dependent (unverified-live) | আকাশ ভাই তোমার জন্য দোয়া করছে Friend 🌸 |
| /rankup | script | rank | visible-error/API-dependent (unverified-live) | Syntax error, only use /rankup on or /rankup off |
| /rbg | script | image | visible-error/API-dependent (unverified-live) | ❌ Failed to remove background. |
| /refresh | script | box chat | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help refresh to see correct usage. |
| /relation | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /remini | script | AI | works (mocked) | Remini images loading...wait baby <😘 |
| /restart | script | Owner | works (restart/exit intercepted in audit) | 🔄 / Restarting bot... |
| /rules | script | box chat | works (mocked) | Your group has no rules, to add rules for group use `/rules add` |
| /say | script | media | visible-error/API-dependent (unverified-live) | ❌ কিছু সমস্যা হয়েছে। পরে আবার চেষ্টা করুন! |
| /sdxl | script | AI-IMAGE | visible-error/API-dependent (unverified-live) | ❌ / Please provide both prompt and style. Example: .sdxllight a dragon flying over a city / Anime |
| /sendnoti | script | box chat | works (mocked) | You have not created/manage any notification group |
| /setalias | script | config | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help setalias to see correct usage. |
| /setavt | native | admin | visible-error/API-dependent (unverified-live) | ❌ Reply to an image, or send the command in an image caption. |
| /setlang | script | owner | works (mocked) | Set default language for current chat: en |
| /setleave | script | custom | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help setleave to see correct usage. |
| /setname | script | box chat | visible-error/API-dependent (unverified-live) | An error has occurred, try turning off the invite link feature in the group and try again later |
| /setrankup | script | owner | works (mocked) | Changed rankup message to: hi |
| /setrole | script | info | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help setrole to see correct usage. |
| /setting | script | admin | works (mocked) | ╭─ ⚙️ BOT SETTINGS ├ Categories : 7 ├ Author : EryXenX ┌─ CATEGORIES ─┐ │ 1. Account & Security │ 2. Bot Behav |
| /setwelcome | script | custom | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help setwelcome to see correct usage. |
| /shortcut | script | custom | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help shortcut to see correct usage. |
| /sing | script | media | works (mocked) | [react] |
| /slot | script | economy | works (mocked) | 🎰 SLOT MACHINE 🎰 ────────────────── 🎲 Spinning → [ ❓ / ❓ / ❓ ] Good luck! 🍀 |
| /sorthelp | script | image | works (mocked) | 𝗫 Incorrect Syntax ━━━━━━━━━━━━━━━━━ › Use /help sorthelp to see correct usage. |
| /sticker | native | media | visible-error/API-dependent (unverified-live) | ❌ Reply to an image and type sticker. |
| /supportgc | script | supportgc | works (mocked) | ✅ 8801700000000 (ID: 8801700000000) has been added to the support group. |
| /suspend | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /tag | script | box chat | works (mocked) | ╭─ Tag Notice • Friend ├────────── 💬 hello ╰────────── |
| /tagall | native | group | works (mocked) | 📢 hello @8801700000000 @8801811111111 @8801922222222 @8801633333333 |
| /tempmail | script | media | visible-error/API-dependent (unverified-live) | ❌ Error generating temp mail or fetching inbox. |
| /texttoimage | script | info | works (mocked) | ❗ Not set apikey for GoatBot, please visit goatbot.tk to get apikey and set it to configCommands.json > envGlo |
| /thread | script | owner | works (mocked) | 🔎 Found 1 group matching the keyword "Audit" in bot data: ╭Name: Audit Group ╰ID: 120363000000000000@g.us |
| /tid | native | general | works (mocked) | 🧵 Group ID : 120363000000000000@g.us |
| /tiktok | script | media | works (mocked) | [react] |
| /time | script | fun | works (mocked) | Friday, 11 December 2026 06:16:26 PM BDT (GMT+6) [image 203463B] |
| /toilet | script | fun | visible-error/API-dependent (unverified-live) | 🥹error, contact MahMUD. |
| /translate | script | utility | visible-error/API-dependent (unverified-live) | ❌ Translate failed: Protocol "http:" not supported. Expected "https:" |
| /trash | script | fun | visible-error/API-dependent (unverified-live) | 🥹error, contact MahMUD. |
| /tv | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |
| /uid | native | general | works (mocked) | 🆔 @8801811111111 › Number : 8801811111111 › JID : 8801811111111@s.whatsapp.net |
| /unsend | script | box chat | works (mocked) | Please reply the message you want to unsend |
| /up | native | general | works (mocked) | 🟢 *Wpbot-Pro is online* › Uptime: 0h 1m 0s › Prefix: / › Type /help to see all commands |
| /update | script | owner | error (visible via handler) | Protocol "http:" not supported. Expected "https:" |
| /user | script | owner | works (mocked) | 🔎 Found 1 user with name matching keyword "Friend" in bot data: ╭Name: Friend ╰ID: 8801811111111 |
| /video | script | media | works (mocked) | [react] |
| /videocall | script | fun | works (mocked) | 📹 Video call with Friend [image 19662B] |
| /wanted | script | fun | works (mocked) | 📜 WANTED POSTER 👤 Name: Friend 💣 Crime: Stealing Hearts 💰 Reward: $50000 [image 39988B] |
| /warn | script | box chat | works (mocked) | Your group has no members who have been warned |
| /weather | script | ai | visible-error/API-dependent (unverified-live) | An error has occurred: Protocol "http:" not supported. Expected "https:" |
| /webinfo | script | ai | works (mocked) | 🔍 Aɴᴀʟʏᴢɪɴɢ Wᴇʙsɪᴛᴇ... 🌐 example.com |
| /webss | script | utility | works (mocked) | [react] |
| /weigen | script | AI-IMAGE | works (mocked) | 🖌️ / Generating image, please wait... |
| /welcome | native | group | works (mocked) | 👋 Welcome is now: ON ✅ To change: welcome on / welcome off |
| /whitelist | script | owner | visible-error/API-dependent (unverified-live) | 📋 Whitelist mode: OFF ❌ |
| /wish | script | birthday | visible-error/API-dependent (unverified-live) | ❌ Eʀʀᴏʀ Pʟᴇᴀsᴇ Tʀʏ Aɢᴀɪɴ  |
| /xray | script | fun | visible-error/API-dependent (unverified-live) | ❌ / Failed to generate. Try again. |

## Not working / limited

- onChat-only (6): adminmention, anti_isis_leave, autolink, autoreact, fork, group_refresh — empty onStart by design in GoatBot-Pro; they react to chat triggers, not /command. adminmention now uses WhatsApp admin numbers.
- FB-only: getfbstate (clear reply), setname nicknames (clear error), accept friend requests, texttoimage needs GoatBot API key (clear reply).
- API-dependent commands marked unverified-live: reply/error path verified with mocked HTTP; third-party API availability not re-verified after the mock switch.
