# Wpbot-Pro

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
| 🔌 **GoatBot-Pro Compatible** | GoatBot-Pro-এর `scripts/cmds` + `scripts/events` ফাইল কোনো change ছাড়াই WhatsApp-এ চলে |
| ⚙️ **Same Structure** | `bot/`, `database/`, `dashboard/`, `func/`, `languages/`, `logger/`, `scripts/` — GoatBot-Pro-র মতোই সাজানো |
| 🌐 **Multi-Language** | `languages/en.lang`, `bn.lang` — `getLang` সহ |
| 🗄️ **Database** | SQLite / JSON / MongoDB — `config.json`-এ `database.type` |
| 🛡️ **Anti-Ban System** | Humanizer delay + typing, rate limit, cooldown, warmup, broadcast guard |
| 🎨 **Group Commands** | kick/add/promote/demote, antilink, welcome, balance/daily, sticker |

> ⚠️ For educational purposes only. এটা unofficial WhatsApp API — spam/abuse
> করলে নম্বর suspend হতে পারে। Any misuse is solely the user's responsibility.

---

## ◈ Setup

```bash
git clone https://github.com/EryXenX/Wpbot-Pro.git
cd Wpbot-Pro
npm install
npm start
```

`npm start` = supervisor (`EryXenX.js`) দিয়ে চালু: crash/autoRestart-এ
নিজে restart, logout/ban (401/403) হলে থেমে যায় (restart করলে ban পাকা হয়)।
Supervisor ছাড়া সরাসরি: `node index.js`।

Terminal-এ QR আসবে → WhatsApp → **Linked devices** → **Link a device**
দিয়ে scan করো। Login session `session/` ফোল্ডারে থাকে, restart-এ আবার
QR লাগবে না।

QR scan কঠিন হলে pairing code:

```bash
PAIRING_NUMBER=8801XXXXXXXXX npm start
```

Log-এ 8-digit code আসবে → WhatsApp → Linked devices →
**Link with phone number**-এ বসাও।

> `session/` হলো login secret — কখনো git-এ commit কোরো না।
> `.githooks/pre-commit` এটা আটকায়:
> `git config core.hooksPath .githooks`

---

## ◈ Running the Bot

### 1. Add your admin number

`config.json`-এ `adminBot`-এ নিজের WhatsApp নম্বর দাও (country code সহ,
`+` ছাড়া), অথবা env `OWNER_NUMBERS=8801XXXXXXXXX`:

```json
"adminBot": ["8801XXXXXXXXX"]
```

### 2. Login

QR scan অথবা pairing code (উপরে Setup দেখো)। কোনো cookie/password লাগে না।

### 3. Deploy

**Railway or a VPS** — দুটোই চলবে:

```bash
npm install
node index.js
```

Railway-তে repo connect করলেই হবে (`railway.json` দেওয়া আছে)।
**Volume জরুরি:** `/app/session` (আর চাইলে `/app/data`) mount না দিলে
প্রতিবার redeploy-তে session মুছে আবার QR scan করতে হবে। Volume অনুযায়ী
`SESSION_DIR=/app/session`, `DATA_DIR=/app/data` variable বসাও।

---

## ◈ Commands

| Command | কাজ |
|---|---|
| `/menu`, `/help [command]` | সব command-এর list / একটার details |
| `/ping` | Bot online কিনা + response time |
| `/kick @user` | Group থেকে বের করা (admin only) |
| `/add 8801XXXXXXXXX` | Group-এ member যোগ (admin only) |
| `/promote @user`, `/demote @user` | Admin বানানো / সরানো (admin only) |
| `/antilink on\|off` | Link দিলে message delete + warn (admin only) |
| `/welcome on\|off` | Join/leave-এ welcome/goodbye (admin only) |
| `/balance [@user]`, `/bal` | Coin balance |
| `/daily` | প্রতিদিন free coin (24 ঘণ্টায় একবার) |
| ছবিতে reply `/sticker` | ছবি থেকে WhatsApp sticker |
| `/pp [@user]`, `/pp group` | Profile picture (privacy থাকলে পাওয়া যাবে না) |
| `/uid [@user]`, `/tid` | WhatsApp নম্বর/JID, chat/group ID |
| `/groupinfo`, `/boxinfo` | Group-এর তথ্য ও admin list |
| `/out confirm` | Bot group ছেড়ে যাবে (admin only) |
| `/download <link>` | Download (placeholder) |

---

## ◈ Command Structure

### GoatBot-Pro command (কোনো change ছাড়াই)

GoatBot-Pro repo-র `scripts/cmds/` আর `scripts/events/` থেকে ফাইল হুবহু
এই project-এর একই ফোল্ডারে copy করে restart দিলেই WhatsApp-এ চলবে।
Compatibility layer (`bot/goatbot/`) GoatBot-এর `config`,
`onStart/onChat/onEvent/onReply/onReaction/onLoad`,
`api/message/event/args`, `usersData/threadsData/globalData/getLang`
সব WhatsApp-এ translate করে দেয়।

সৎ সীমা: Facebook-only জিনিস চলবে না — `api.getAppState()`,
`getCookies()`, `changeAvatar()`, `graph.facebook.com` avatar,
thread color/emoji/nickname (no-op)। `canvas` লাগে এমন command-এ
আলাদা `npm install canvas` লাগবে; `axios`/`fs-extra` দেওয়া আছে।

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

`bot/commands/`-এ নতুন ফাইল রাখলেই auto-load হবে:

```js
export default {
  config: { name: "hello", aliases: ["hi"], category: "general",
            description: "হ্যালো বলা", usage: "hello", role: 0 },
  async run({ reply }) { return reply("হ্যালো ভাই! 👋"); },
};
```

---

## ◈ Permission Roles

| Value | Who can use |
| --- | --- |
| `0` | Everyone |
| `1` | Group admins only |
| `2` | Bot admins only (`config.json`-এর `adminBot`) |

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

| Field | কাজ |
|---|---|
| `prefix`, `nickNameBot`, `language` | prefix (`/`), bot-এর নাম, ভাষা (`en`/`bn`) |
| `adminBot` | owner নম্বর list (env `OWNER_NUMBERS` override করে) |
| `humanizer` | reply-এর আগে typing + random delay, cooldown, per-minute cap |
| `antiBan` | rate limit, duplicate/broadcast guard, warmup, first-contact guard |
| `noPrefix`, `adminOnly`, `whiteListMode(Thread)`, `antiInbox` | কে কোথায় bot ব্যবহার করতে পারবে |
| `reactUnsend` | 😡/🤬 react দিলে message delete |
| `database.type` | `sqlite` (default) / `json` / `mongodb` (env `MONGODB_URI`) |
| `dashBoard` | status dashboard — env `DASHBOARD_TOKEN` লাগবে |
| `serverUptime`, `keepAlive`, `autoUptime` | `/health` endpoint + নিজেকে ping; `serverUptime.socket` = SSE channel `/uptime/<channelName>` (token env `UPTIME_SOCKET_TOKEN`) |
| `autoRestart` | ms বা cron (`0 0 * * *`) |
| `autoLoadScripts` | scripts edit করলে auto reload |
| `optionsWa.selfListen` / `selfListenEvent` | নিজের নম্বর থেকে group-এ command চলবে কিনা / bot নিজে ঘটানো event handler-এ ঢুকবে কিনা |
| `optionsWa.updatePresence` | সবসময় online দেখাবে কিনা (default false) |
| `notiWhenListenError` | connection error-এ Telegram/Discord notification (env token) |

Secret (MongoDB URI, dashboard token, telegram token) **কখনো config-এ
লিখো না** — env variable-এ দাও (`.env.example` দেখো)। কোন system
ported/equivalent/impossible তার পুরো list `INVENTORY.md`-তে।

---

## ◈ Command Anti-Spam (Humanizer) + Anti-Ban

প্রতিটা command reply humanizer দিয়ে যায় — typing indicator সহ random
delay, একই command-এর cooldown, per-minute cap। GoatBot command-এর
send-ও একই anti-ban queue দিয়ে যায় (bypass নাই)। সাথে:
per-user/group/global rate limit, একই message বারবার/broadcast block,
অচেনা নম্বরে আগে message না পাঠানো, group operation (add/remove)
rate guard, reconnect backoff, 401/402/403/406 (logout/ban) আর বারবার
440 হলে থামা।

Socket-level (Baileys default-এর বিপরীতে): `syncFullHistory: false`
(pairing-এর পর full history টানে না), `markOnlineOnConnect: false`
(সবসময় online না), `cachedGroupMetadata` (group-এ প্রতি message-এ
participant list fetch না — Baileys FAQ অনুযায়ী এটাই group ban-এর
প্রধান কারণ), `getMessage` cache, status/newsletter ignore, autoseen
(instant blue tick) default off।

নতুন pairing-এর পর **30 মিনিট quiet period** — কোনো reply যাবে না
(`antiBan.newPairingQuietMinutes`, 0 করলে বন্ধ)। তারপর 7 দিন warmup:
daily cap 50→100→150→200→250→300 ramp। Pairing-এর পরপরই send-ই
নতুন নম্বর suspend হওয়ার সবচেয়ে বড় কারণ — এই সময়টা ধৈর্য ধরো।
সব `config.json`-এ tunable, default safe।

সৎ কথা: unofficial API-তে **100% ban-free guarantee সম্ভব না**। এই
কাজগুলো করলে ban risk অনেক বাড়ে: নতুন নম্বরে সাথে সাথে অনেক group,
broadcast, অচেনা নম্বরে message, humanizer/antiBan বন্ধ করা, বারবার
logout/login, datacenter/VPS/Railway IP থেকে নতুন নম্বর চালানো
(WhatsApp network reputation score করে — সম্ভব হলে বাড়ির internet/
নিজের দেশের IP), একই নম্বর বারবার pair করা। নিরাপদ ব্যবহার: পুরনো
নম্বর, অল্প group দিয়ে শুরু, শুধু reply, limit default-ই রাখো।
অন্যদের bot টিকে থাকার মূল কারণ সাধারণত পুরনো নম্বর + ধীরে শুরু —
কোনো setting-ই guarantee দেয় না।

Account suspend হলে WhatsApp-এর **Request review** চাপ দাও (বেশিরভাগ
review 24 ঘণ্টার মধ্যে হয়), review চলাকালে bot বন্ধ রাখো।

---

## ◈ Structure

```
Wpbot-Pro/
├── bot/                  # handler, commandLoader, commands/, goatbot/ compat layer
├── dashboard/            # status dashboard
├── data/                 # runtime data (git-এ যাবে না)
├── database/             # sqlite/json/mongodb backend + store
├── func/                 # utils, target, lang, antiban
├── languages/            # en.lang, bn.lang
├── logger/               # pino logger
├── scripts/
│   ├── cmds/             # GoatBot-Pro command ফাইল হুবহু এখানে রাখো
│   └── events/           # GoatBot-Pro event ফাইল হুবহু এখানে রাখো
├── .githooks/            # session/.env commit আটকায়
├── config.json           # সব setting
├── configCommands.json   # commandBanned, envGlobal/Commands/Events
├── config.js             # config loader (env override)
├── index.js              # entry — login (QR/pairing), reconnect
├── utils.js              # func/utils.js re-export
├── EryXenX.js            # entry — supervisor (crash restart, ban-এ থামে) + credit
├── versions.json
├── update.js / updater.js / restoreBackup.js
├── Dockerfile / Procfile / railway.json
├── INVENTORY.md          # GoatBot-Pro system → Wpbot-Pro status
└── session/              # WhatsApp login (git-এ যাবে না)
```

## ◈ Test

```bash
npm test        # unit test — QR/login লাগে না
npm run check   # সব ফাইলের syntax check
```

---

## ◈ Credit

- **EryXenX (Mohammad Akash)** — Wpbot-Pro, GoatBot-Pro
- Structure & command system: [GoatBot-Pro](https://github.com/EryXenX/GoatBot-Pro) / Goat Bot V2 by ntkhang03
- WhatsApp engine: [Baileys](https://github.com/WhiskeySockets/Baileys)
