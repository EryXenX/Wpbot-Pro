# WhatsApp Bot — GoatBot-Pro স্টাইল

GoatBot-Pro-এর মতো prefix command system-ওয়ালা WhatsApp bot, [Baileys](https://github.com/WhiskeySockets/Baileys) দিয়ে বানানো। প্রতিটা command আলাদা ফাইলে (`src/commands/`), নতুন command যোগ করতে ওই ফোল্ডারে ফাইল রাখলেই auto-load হবে।

## Feature

| Command | কাজ |
|---|---|
| `/menu`, `/help [command]` | সব command-এর list / একটার details |
| `/ping` | Bot online কিনা + response time |
| `/kick @user` | Group থেকে বের করা (admin only, mention/reply/নম্বর) |
| `/add 8801XXXXXXXXX` | Group-এ member যোগ (admin only) |
| `/promote @user`, `/demote @user` | Admin বানানো / সরানো (admin only) |
| `/antilink on\|off` | Link দিলে message delete + warn (admin only) |
| `/welcome on\|off` | Join/leave-এ welcome/goodbye message (admin only) |
| `/balance [@user]`, `/bal` | Coin balance |
| `/daily` | প্রতিদিন free coin (24 ঘণ্টায় একবার, 100–500) |
| ছবিতে reply `/sticker` | ছবি থেকে WhatsApp sticker |
| `/download <link>` | Download — এখন placeholder, আসল downloader পরে বসবে |

Role system GoatBot-এর মতো: `0` = সবাই, `1` = group admin, `2` = bot owner।

## Local-এ চালানো

```bash
npm install
OWNER_NUMBERS=8801XXXXXXXXX npm start
```

Terminal-এ QR আসবে → WhatsApp → **Linked devices** → **Link a device** দিয়ে scan করো। Login session `session/` ফোল্ডারে থাকে, restart-এ আবার QR লাগবে না।

QR scan কঠিন হলে pairing code: `PAIRING_NUMBER=8801XXXXXXXXX npm start` — log-এ 8-digit code আসবে, WhatsApp → Linked devices → **Link with phone number**-এ বসাও।

## Setting (Environment Variable)

| Variable | Default | কাজ |
|---|---|---|
| `PREFIX` | `/` | Command prefix |
| `BOT_NAME` | `Wpbot-Pro` | Bot-এর নাম |
| `OWNER_NUMBERS` | — | Owner নম্বর, comma দিয়ে একাধিক (country code সহ, `+` ছাড়া) |
| `SESSION_DIR` | `./session` | WhatsApp login session-এর ফোল্ডার |
| `DATA_DIR` | `./data` | Economy/group setting database (`db.json`) |
| `PAIRING_NUMBER` | — | দিলে QR-এর বদলে pairing code |
| `LOG_LEVEL` | `info` | Log level |

## Railway-তে Deploy

1. এই ফোল্ডারটা GitHub repo-তে push করো (অথবা Railway CLI দিয়ে deploy)।
2. Railway → New Project → Deploy from GitHub repo সিলেক্ট করো। `railway.json` আছে, start command নিজে থেকেই `npm start` হবে।
3. **Variables** ট্যাবে `OWNER_NUMBERS` (আর চাইলে `PREFIX`, `BOT_NAME`) বসাও।
4. **Volume যোগ করো (জরুরি):** Service → Volumes → mount path `/app/session`। আরেকটা volume `/app/data`-তে দিলে economy balance-ও redeploy-তে টিকে থাকবে। Volume না দিলে প্রতিবার redeploy-তে session মুছে আবার QR scan করতে হবে।
   - Volume-এর path অনুযায়ী `SESSION_DIR=/app/session`, `DATA_DIR=/app/data` variable বসাও।
5. Deploy হলে **Logs**-এ QR আসবে — scan করো। QR log-এ পড়া কঠিন হলে `PAIRING_NUMBER` variable-এ নিজের নম্বর দিয়ে redeploy করো, log-এ pairing code আসবে।

> ⚠️ এটা unofficial WhatsApp Web API (Baileys)। Spam/abuse করলে নম্বর ban হতে পারে — নিজের দায়িত্বে, পরিমিতভাবে ব্যবহার করো।

## GoatBot-Pro-এর Command/Event সরাসরি চালানো

GoatBot-Pro repo-র `scripts/cmds/` আর `scripts/events/` থেকে ফাইল
**কোনো change ছাড়া** এই project-এর একই ফোল্ডারে copy করে restart দিলেই
WhatsApp-এ চলবে — compatibility layer (`src/goatbot/`) GoatBot-এর
`config`, `onStart/onChat/onEvent/onReply/onReaction/onLoad`,
`api/message/event/args`, `usersData/threadsData/globalData/getLang`
সব WhatsApp (Baileys)-এ translate করে দেয়। Data থাকে
`data/goatbot-data.json`-এ। একই নামের native command থাকলে
GoatBot-এরটাই জিতবে।

সৎ সীমা: Facebook-only জিনিস চলবে না — `api.getAppState()`,
`getCookies()`, `changeAvatar()`, `graph.facebook.com` avatar,
thread color/emoji/nickname (no-op)। `canvas` লাগে এমন command-এ
আলাদা `npm install canvas` লাগবে; `axios`/`fs-extra` দেওয়া আছে।
Load fail হলে bot চলবে, log-এ কারণসহ warning আসবে।

## নতুন Command যোগ করা

`src/commands/`-এ নতুন ফাইল বানাও, যেমন `hello.js`:

```js
export default {
  config: {
    name: "hello",
    aliases: ["hi"],
    category: "general",
    description: "হ্যালো বলা",
    usage: "hello",
    role: 0,          // 0 সবাই, 1 group admin, 2 owner
    groupOnly: false, // true হলে শুধু group-এ চলবে
  },
  async run({ reply, args, sender, store }) {
    return reply("হ্যালো ভাই! 👋");
  },
};
```

Restart দিলেই `/hello` চলবে, `/menu`-তেও নিজে থেকে আসবে।

## Test

```bash
npm test        # unit test — QR/login লাগে না
npm run check   # সব ফাইলের syntax check
```

## Structure

```
whatsapp-bot/
├── index.js            # entry — connect, QR/pairing, reconnect, session persist
├── config.js           # env থেকে সব setting
├── railway.json        # Railway deploy config
├── Procfile
├── scripts/
│   ├── cmds/           # GoatBot-Pro command ফাইল হুবহু এখানে রাখো
│   └── events/         # GoatBot-Pro event ফাইল হুবহু এখানে রাখো
├── src/
│   ├── goatbot/        # GoatBot-Pro compatibility layer
│   ├── handler.js      # anti-link + command dispatch + welcome
│   ├── commandLoader.js
│   ├── commands/       # একটা command = একটা ফাইল
│   └── lib/            # store (JSON db), utils, target resolver
├── session/            # WhatsApp login (git-এ যাবে না)
└── data/               # db.json — balance, group setting (git-এ যাবে না)
```

## GoatBot-Pro-এর সব System (config.json)

এখন GoatBot-Pro-এর মতোই `config.json` + `configCommands.json` আছে —
কোন system ported/equivalent/impossible তার পুরো list `INVENTORY.md`-তে।
মূল field-গুলো:

| Field | কাজ |
|---|---|
| `prefix`, `nickNameBot`, `language` | prefix, bot-এর নাম, ভাষা (`languages/en.lang` / `bn.lang`) |
| `adminBot` | owner নম্বর list (env `OWNER_NUMBERS` override করে) |
| `humanizer` | reply-এর আগে typing + random delay, command cooldown, per-minute cap |
| `antiBan` | rate limit, duplicate/broadcast guard, warmup, first-contact guard |
| `noPrefix`, `adminOnly`, `whiteListMode(Thread)`, `antiInbox` | কে কোথায় bot ব্যবহার করতে পারবে |
| `reactUnsend` | 😡/🤬 react দিলে message delete |
| `database.type` | `sqlite` (default) / `json` / `mongodb` (env `MONGODB_URI`) |
| `dashBoard` | status dashboard — env `DASHBOARD_TOKEN` লাগবে |
| `serverUptime`, `keepAlive`, `autoUptime` | `/health` endpoint + নিজেকে ping |
| `autoRestart` | ms বা cron (`0 0 * * *`) |
| `autoLoadScripts` | scripts edit করলে auto reload |
| `optionsWa.selfListen` | নিজের নম্বর থেকে group-এ command চলবে কিনা |
| `optionsWa.updatePresence` | সবসময় online দেখাবে কিনা (default false) |
| `notiWhenListenError` | connection error-এ Telegram/Discord notification (env token) |

Secret (MongoDB URI, dashboard token, telegram token) **কখনো config-এ
লিখো না** — env variable-এ দাও (`.env.example` দেখো)।

## ⚠️ Anti-Ban নিয়ম (account suspend এড়াতে)

সৎ কথা: এটা unofficial WhatsApp API — **100% ban-free guarantee সম্ভব না**।
Bot-এ humanizer + anti-ban layer default on আছে (typing সহ random delay,
rate limit, cooldown, একই message বারবার/broadcast block, নতুন account-এ
warmup, অচেনা নম্বরে আগে message না পাঠানো, reconnect backoff, 401/403-এ
থামা)। তবু এই কাজগুলো করলে ban risk অনেক বাড়ে:

- নতুন/সদ্য খোলা নম্বরে সাথে সাথে অনেক group-এ bot চালানো
- একই message অনেক chat-এ পাঠানো (broadcast/notification command)
- অচেনা নম্বরে নিজে থেকে message পাঠানো
- humanizer/antiBan বন্ধ করে instant reply, বা limit বাড়িয়ে দেওয়া
- বারবার logout/login, session মুছে আবার pairing করা
- অনেক group-এ join করে সাথে সাথে command spam
- অন্যের report/block খাওয়া — কেউ report করলেই risk বাড়ে

নিরাপদ ব্যবহার: পুরনো, স্বাভাবিকভাবে ব্যবহৃত নম্বর; প্রথম কয়েকদিন অল্প
group-এ অল্প ব্যবহার (warmup); শুধু reply, broadcast না; limit default-ই রাখো।

### Account suspend হলে

WhatsApp-এর **Request review** button চাপ দাও — বেশিরভাগ review 24
ঘণ্টার মধ্যে হয়। Review চলাকালে বারবার login/reconnect চেষ্টা কোরো না,
bot বন্ধ রাখো। Account ফিরলে session ফোল্ডার মুছে নতুন করে login করে
warmup মেনে আস্তে আস্তে চালু করো। বারবার suspend হলে ওই নম্বরে bot
আর না চালানোই ভালো।
