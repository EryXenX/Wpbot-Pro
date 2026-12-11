# Wpbot-Pro

<p align="center"><img src="dashboard/assets/logo.svg" alt="Wpbot-Pro logo" width="140"></p>

![Version](https://img.shields.io/badge/Version-1.0.0-0E7C86?style=for-the-badge&logo=github&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Base](https://img.shields.io/badge/Structure-GoatBot--Pro-0E7C86?style=for-the-badge&logo=github&logoColor=white)
![Engine](https://img.shields.io/badge/Engine-Baileys%20(WhatsApp)-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)

---

## ◈ About

Assalamu Alaikum! **Wpbot-Pro** is a WhatsApp bot built in the exact
structure of [**GoatBot-Pro**](https://github.com/EryXenX/GoatBot-Pro),
rebuilt and maintained by **EryXenX (Mohammad Akash)**. Same folder layout,
same `config.json`, same command/event system — the engine inside is
WhatsApp ([Baileys](https://github.com/WhiskeySockets/Baileys)) instead of
Facebook.

| Feature | Description |
| --- | --- |
| 🔌 **GoatBot-Pro Compatible** | GoatBot-Pro's `scripts/cmds` + `scripts/events` files run on WhatsApp without any changes |
| ⚙️ **Same Structure** | `bot/`, `database/`, `dashboard/`, `func/`, `languages/`, `logger/`, `scripts/` — laid out just like GoatBot-Pro |
| 🌐 **Multi-Language** | `languages/en.lang`, `bn.lang` — with `getLang` |
| 🗄️ **Database** | SQLite / JSON / MongoDB — `database.type` in `config.json` |
| 🛡️ **Anti-Ban System** | Humanizer delay + typing, rate limit, cooldown, warmup, broadcast guard |
| 🎨 **Group Commands** | kick/add/promote/demote, antilink, welcome, balance/daily, sticker |

> ⚠️ For educational purposes only. This is an unofficial WhatsApp API — spam/abuse
> can get your number suspended. Any misuse is solely the user's responsibility.

---

## ◈ Setup

```bash
git clone https://github.com/EryXenX/Wpbot-Pro.git
cd Wpbot-Pro
npm install
npm start
```

`npm start` = starts via the supervisor (`EryXenX.js`): it restarts itself
on crash/autoRestart, and stops on logout/ban (401/403) (restarting would
make the ban permanent). To run directly without the supervisor: `node index.js`.

A QR code will appear in the terminal → WhatsApp → **Linked devices** → **Link a device**
and scan it. The login session stays in the `session/` folder, so you won't
need to scan a QR again on restart.

If QR scanning is difficult, use a pairing code:

```bash
PAIRING_NUMBER=8801XXXXXXXXX npm start
```

An 8-digit code will appear in the log and on the live link root page
(for example `https://wpbot.onrender.com/`) → WhatsApp → Linked devices →
enter it in **Link with phone number**. The page auto-refreshes and shows
**Connected** after login. Anyone with the link can see the code while it is
waiting, so do not share the link during pairing.

No number in config/env? Just open the live link, enter the WhatsApp number
there, and the pairing code appears on the same page. The number is kept in
memory only and is never shown on the page or in logs (masked only, like
`8801*****78`). After login the input and code disappear. Pairing submits
are rate-limited per IP.

> `session/` is a login secret — never commit it to git.
> `.githooks/pre-commit` blocks this:
> `git config core.hooksPath .githooks`

### Startup logs

On start the bot prints a banner and a plain-text summary (no JSON): prefix,
language, database, commands/events loaded, anti-ban/humanizer status,
dashboard/health port, session state, then connecting/connected. Example:

```text
==================================================
  Wpbot-Pro v1.0.0
  WhatsApp Bot by EryXenX
==================================================
[15:22:55] [ INFO] Prefix: / | Language: en | Timezone: Asia/Dhaka
[15:22:55] [  OK ] Database ready: sqlite
[15:22:56] [  OK ] Commands loaded: 184 (22 native + 162 scripts, 172 unique names)
[15:22:56] [  OK ] Events loaded: 6
[15:22:56] [ INFO] Anti-ban: ON (warmup 7d, quiet 30min) | Humanizer: ON (reply delay 1-2s)
[15:22:56] [  OK ] Session found: saved login (8801*****24)
[15:22:56] [ INFO] Connecting to WhatsApp...
```

---

## ◈ Running the Bot

### 1. Add your admin number

Put your own WhatsApp number in `adminBot` in `config.json` (with country code,
without `+`), or use the env `OWNER_NUMBERS=8801XXXXXXXXX`:

```json
"adminBot": ["8801XXXXXXXXX"]
```

### 2. Login

QR scan or pairing code (see Setup above). No cookie/password needed.

### 3. Deploy

**Docker** — the included `Dockerfile` is all you need (Railway, a VPS, or anywhere Docker runs):

```bash
docker build -t wpbot-pro .
docker run -d --name wpbot-pro -v wpbot-session:/app/session -v wpbot-data:/app/data wpbot-pro
```

On Railway, just connect the repo — it builds from the `Dockerfile` automatically.
**A volume is essential:** without mounting `/app/session` (and optionally `/app/data`),
the session is wiped on every redeploy and you'll have to scan the QR again. Set the
`SESSION_DIR=/app/session`, `DATA_DIR=/app/data` variables to match the volume.

**Render (free):** New → Web Service → connect this repo → Runtime: Docker → deploy.
No extra setup needed: on Render the bot automatically binds Render's `PORT`, serves
`/health`, and pings its own public URL every 10 minutes so the free instance does not
spin down after 15 idle minutes. Note: staying awake 24/7 uses up Render's free monthly
instance hours, and free instances have no persistent disk, so the session is lost on
redeploy/restart and pairing is needed again.

---

## ◈ Commands

| Command | Description |
|---|---|
| `/menu`, `/help [command]` | List of all commands / details for one |
| `/ping` | Whether the bot is online + response time |
| `/kick @user` | Remove from the group (admin only) |
| `/add 8801XXXXXXXXX` | Add a member to the group (admin only) |
| `/promote @user`, `/demote @user` | Make/remove admin (admin only) |
| `/antilink on\|off` | Delete message + warn if a link is posted (admin only) |
| `/welcome on\|off` | Welcome/goodbye on join/leave (admin only) |
| `/balance [@user]`, `/bal` | Coin balance |
| `/daily` | Free coins every day (once per 24 hours) |
| Reply to an image with `/sticker` | WhatsApp sticker from an image |
| `/pp [@user]`, `/pp group` | Profile picture (unavailable if privacy settings block it) |
| `/uid [@user]`, `/tid` | WhatsApp number/JID, chat/group ID |
| `/groupinfo`, `/boxinfo` | Group info and admin list |
| `/out confirm` | Bot leaves the group (admin only) |
| `/download <link>` | Download (placeholder) |

---

## ◈ Command Structure

### GoatBot-Pro command (without any changes)

Copy files as-is from the GoatBot-Pro repo's `scripts/cmds/` and `scripts/events/`
into the same folders in this project and restart — they'll run on WhatsApp.
The compatibility layer (`bot/goatbot/`) translates all of GoatBot's `config`,
`onStart/onChat/onEvent/onReply/onReaction/onLoad`,
`api/message/event/args`, `usersData/threadsData/globalData/getLang`
to WhatsApp.

Honest limits: Facebook-only things won't work — `api.getAppState()`,
`getCookies()`, `changeAvatar()`, `graph.facebook.com` avatar,
thread color/emoji/nickname (no-op). Commands that need `canvas` require
a separate `npm install canvas`; `axios`/`fs-extra` are included.

```js
module.exports = {
  config: {
    name: "commandname",
    version: "1.0.0",
    author: "YourName",
    countDown: 5,
    role: 0,
    shortDescription: "...",
    category: "fun",
    guide: "{prefix}commandname [args]"
  },
  onStart: async function ({ api, event, args, message, getLang }) {
    message.reply("Hello!");
  },
  onReply: async function ({ api, event, Reply, message }) {
    if (event.senderID !== Reply.author) return;
    message.reply(`You replied: ${event.body}`);
  },
  onChat: async function ({ api, event, message }) {
    if (event.body === "hello") message.reply("hi!");
  },
  onEvent: async function ({ api, event, message }) {
    if (event.logMessageType === "log:subscribe") message.reply("Welcome!");
  }
};
```

### Native command

Put a new file in `bot/commands/` and it auto-loads:

```js
export default {
  config: { name: "hello", aliases: ["hi"], category: "general",
            description: "Say hello", usage: "hello", role: 0 },
  async run({ reply }) { return reply("Hello brother! 👋"); },
};
```

---

## ◈ Permission Roles

| Value | Who can use |
| --- | --- |
| `0` | Everyone |
| `1` | Group admins only |
| `2` | Bot admins only (`adminBot` in `config.json`) |

---

## ◈ API Reference

```js
message.reply("text")
api.sendMessage("text", threadID)
api.sendMessage({ body: "text", attachment }, threadID)
api.setMessageReaction("✅", event.messageID)
api.unsendMessage(messageID)
api.getCurrentUserID()
await api.getThreadInfo(threadID)
await api.getUserInfo(userID)
api.removeUserFromGroup(userID, threadID)
api.addUserToGroup(userID, threadID)
```

## ◈ onReply Pattern

```js
const sent = await message.reply("What's your name?");
global.GoatBot.onReply.set(sent.messageID, {
  commandName: "mycommand", messageID: sent.messageID,
  author: event.senderID, step: 1
});
```

## ◈ Event Types

```js
switch (event.logMessageType) {
  case "log:subscribe":    // member join
  case "log:unsubscribe":  // member leave
}
```

---

## ◈ config.json Key Options

| Field | Description |
|---|---|
| `prefix`, `nickNameBot`, `language` | prefix (`/`), bot name, language (`en`/`bn`) |
| `adminBot` | owner number list (env `OWNER_NUMBERS` overrides it) |
| `humanizer` | typing + random delay before replying, cooldown, per-minute cap |
| `antiBan` | rate limit, duplicate/broadcast guard, warmup, first-contact guard |
| `noPrefix`, `adminOnly`, `whiteListMode(Thread)`, `antiInbox` | who can use the bot where |
| `reactUnsend` | delete message on 😡/🤬 reaction |
| `database.type` | `sqlite` (default) / `json` / `mongodb` (env `MONGODB_URI`) |
| `dashBoard` | status dashboard — requires env `DASHBOARD_TOKEN` |
| `serverUptime`, `keepAlive`, `autoUptime` | `/health` endpoint + self-ping; `serverUptime.socket` = SSE channel `/uptime/<channelName>` (token env `UPTIME_SOCKET_TOKEN`) |
| `autoRestart` | ms or cron (`0 0 * * *`) |
| `autoLoadScripts` | auto-reload when scripts are edited |
| `optionsWa.selfListen` / `selfListenEvent` | whether commands from your own number work in groups / whether events caused by the bot itself enter handlers |
| `optionsWa.updatePresence` | whether to always show online (default false) |
| `notiWhenListenError` | Telegram/Discord notification on connection error (env token) |

**Never write secrets** (MongoDB URI, dashboard token, telegram token) **in config**
— put them in env variables (see `.env.example`). The full list of which systems are
ported/equivalent/impossible is in `INVENTORY.md`.

---

## ◈ Command Anti-Spam (Humanizer) + Anti-Ban

Every command reply goes through the humanizer — random delay with a typing
indicator, cooldown for the same command, per-minute cap. Sends from GoatBot
commands go through the same anti-ban queue too (no bypass). On top of that:
per-user/group/global rate limits, blocking the same message repeatedly/broadcasts,
not messaging unknown numbers first, group operation (add/remove)
rate guard, reconnect backoff, and stopping on 401/402/403/406 (logout/ban) and
repeated 440s.

Socket-level (contrary to Baileys defaults): `syncFullHistory: false`
(doesn't pull full history after pairing), `markOnlineOnConnect: false`
(not always online), `cachedGroupMetadata` (no participant list fetch on every
group message — per the Baileys FAQ this is the main cause of group bans),
`getMessage` cache, status/newsletter ignored, autoseen
(instant blue tick) default off.

After a new pairing there's a **30-minute quiet period** — no replies go out
(`antiBan.newPairingQuietMinutes`, set 0 to disable). Then a 7-day warmup:
daily cap ramp 50→100→150→200→250→300. Sending immediately after pairing is
the biggest reason new numbers get suspended — be patient during this time.
Everything is tunable in `config.json`, defaults are safe.

Honest truth: with an unofficial API, a **100% ban-free guarantee is not possible**. These
things greatly increase ban risk: joining many groups immediately on a new number,
broadcasting, messaging unknown numbers, turning off humanizer/antiBan, repeated
logout/login, running a new number from a datacenter/VPS/Railway IP
(WhatsApp scores network reputation — use home internet/your own country's IP
if possible), pairing the same number repeatedly. Safe usage: an old
number, start with few groups, reply only, keep limits at default.
The main reason other people's bots survive is usually an old number + starting slowly —
no setting gives a guarantee.

If the account is suspended, press WhatsApp's **Request review** (most
reviews complete within 24 hours), and keep the bot off during the review.

---

## ◈ Structure

```
Wpbot-Pro/
├── bot/                  # handler, commandLoader, commands/, goatbot/ compat layer
├── dashboard/            # status dashboard
├── data/                 # runtime data (not committed to git)
├── database/             # sqlite/json/mongodb backend + store
├── func/                 # config loader, utils, target, lang, antiban
├── languages/            # en.lang, bn.lang
├── logger/               # pino logger
├── scripts/
│   ├── cmds/             # put GoatBot-Pro command files here as-is
│   └── events/           # put GoatBot-Pro event files here as-is
├── .githooks/            # blocks committing session/.env
├── config.json           # all settings
├── configCommands.json   # commandBanned, envGlobal/Commands/Events
├── index.js              # entry — login (QR/pairing), reconnect
├── utils.js              # func/utils.js re-export
├── EryXenX.js            # entry — supervisor (crash restart, stops on ban) + credit
├── versions.json
├── update.js / updater.js / restoreBackup.js
├── Dockerfile
├── INVENTORY.md          # GoatBot-Pro system → Wpbot-Pro status
└── session/              # WhatsApp login (not committed to git)
```

## ◈ Check

```bash
npm run check   # syntax check for all files
```

---

## ◈ Credit

- **EryXenX (Mohammad Akash)** — Wpbot-Pro, GoatBot-Pro
- Structure & command system: [GoatBot-Pro](https://github.com/EryXenX/GoatBot-Pro) / Goat Bot V2 by ntkhang03
- WhatsApp engine: [Baileys](https://github.com/WhiskeySockets/Baileys)
