// WhatsApp Bot — GoatBot-Pro-এর সব system WhatsApp equivalent সহ (Baileys)।
// চালানো: npm start → QR scan বা pairing code (config.json / env)।
// ⚠️ Unofficial bot: anti-ban layer আছে, তবু 100% ban-free guarantee সম্ভব না।

import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.js";
import { loadCommands } from "./bot/commandLoader.js";
import { handleMessage, handleGroupParticipants, handleReaction, handleGroupUpdate } from "./bot/handler.js";
import { Store } from "./database/store.js";
import { GoatBotCompat } from "./bot/goatbot/index.js";
import { AntiBan } from "./func/antiban.js";
import { createDatabase } from "./database/database.js";
import { startDashboard } from "./dashboard/dashboard.js";
import { getLang } from "./func/lang.js";
import { createLogger } from "./logger/logger.js";
import { HttpsProxyAgent } from "https-proxy-agent";
import pino from "pino";
import { EXIT_FATAL, EXIT_LISTEN_RESTART } from "./func/supervisor.js";
import { syncThreadsOnStart } from "./func/thread-sync.js";
import { buildSocketConfig, GroupMetadataCache, MessageCache, TtlCache, classifyDisconnect } from "./func/socket-config.js";

const logger = createLogger(config.logLevel);
const startedAt = Date.now();
let reconnectTries = 0;
let consecutive440 = 0;
let cachedWaVersion; // প্রতি reconnect-এ latest version fetch না (docs: not recommended)
const groupCache = new GroupMetadataCache();
const messageCache = new MessageCache();
const msgRetryCounterCache = new TtlCache({ ttlMs: 3600000, max: 2000 });
let restartListenPending = false; // পরিকল্পিত restartListen — reconnect budget খাবে না
let dashboardStarted = false;
let timersStarted = false;

// session প্রথম কবে তৈরি — warmup mode-এর হিসাব
function accountCreatedAt() {
  try {
    return fs.statSync(path.join(config.sessionDir, "creds.json")).birthtimeMs || null;
  } catch {
    return null;
  }
}

async function notifyListenError(text) {
  const n = config.notiWhenListenError || {};
  try {
    if (n.telegram?.enable && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }),
      });
    }
    if (n.discordHook?.enable && process.env.DISCORD_WEBHOOK_URL) {
      await fetch(process.env.DISCORD_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "notiWhenListenError failed");
  }
}

// autoRestart (ms বা cron "m h * * *"), keepAlive, autoUptime — GoatBot config অনুযায়ী
function startTimers() {
  if (timersStarted) return;
  timersStarted = true;
  const t = config.autoRestart?.time;
  if (typeof t === "number" && t > 0) {
    setTimeout(() => process.exit(0), t).unref?.();
    logger.info({ ms: t }, "autoRestart scheduled");
  } else if (typeof t === "string" && /^\S+ \S+ \* \* \*$/.test(t.trim())) {
    const [m, h] = t.trim().split(/\s+/).map(Number);
    const check = () => {
      const now = new Date(new Date().toLocaleString("en-US", { timeZone: config.timeZone }));
      if (now.getHours() === h && now.getMinutes() === m) process.exit(0);
    };
    setInterval(check, 30000).unref?.();
    logger.info({ cron: t }, "autoRestart cron scheduled");
  }
  const ping = async (url) => {
    try {
      await fetch(url);
    } catch {}
  };
  if (config.keepAlive?.enable) {
    const url =
      config.keepAlive.url ||
      (process.env.RENDER_EXTERNAL_URL
        ? process.env.RENDER_EXTERNAL_URL + (config.keepAlive.path || "/health")
        : process.env.RENDER_EXTERNAL_HOSTNAME
          ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}${config.keepAlive.path || "/health"}`
          : "");
    if (url) setInterval(() => ping(url), (config.keepAlive.interval || 10) * 60000).unref?.();
  }
  const uptimeUrl = config.autoUptime?.url || process.env.API_SERVER_EXTERNAL ||
    (process.env.REPL_SLUG && process.env.REPL_OWNER ? `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co` : "");
  if (config.autoUptime?.enable && uptimeUrl) {
    setInterval(() => ping(uptimeUrl), (config.autoUptime.timeInterval || 180) * 1000).unref?.();
  }
  // backup: প্রতিদিন data/backup-<date>.json (db + goatbot-data)
  const doBackup = () => {
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      const stamp = new Date().toISOString().slice(0, 10);
      for (const f of ["db.json", "goatbot-data.json"]) {
        const src = path.join(config.dataDir, f);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(config.dataDir, `backup-${stamp}-${f}`));
      }
    } catch {}
  };
  doBackup();
  setInterval(doBackup, 86400000).unref?.();
}

export async function start() {
  // .bot.pid lock: একই session-এ double-instance আটকায় (GoatBot supervisor-এর equivalent অংশ)
  if (!start._locked) {
    start._locked = true;
    try {
      const pidFile = ".bot.pid";
      const old = Number(fs.readFileSync(pidFile, "utf8")) || 0;
      if (old && old !== process.pid) { try { process.kill(old, 0); console.log(`❌ Bot already running (pid ${old})`); process.exit(EXIT_FATAL); } catch {} }
      fs.writeFileSync(pidFile, String(process.pid));
      process.on("exit", () => { try { fs.unlinkSync(pidFile); } catch {} });
    } catch {}
    // bot/custom.js hook (GoatBot custom.js equivalent)
    try {
      const custom = await import("./bot/custom.js");
      await custom.default?.({ config, logger });
    } catch (err) { logger.warn({ err: String(err) }, "bot/custom.js failed"); }
  }
  const commands = await loadCommands();
  if (!start._db) start._db = await createDatabase(config, logger);
  const store = new Store(config.dataDir, start._db);
  await store.initFromBackend();
  if (!start._antiban)
    start._antiban = new AntiBan(config, { accountCreatedAt: accountCreatedAt() || Date.now() });
  const antiban = start._antiban;
  if (!start._goat) {
    start._goat = new GoatBotCompat({ dataDir: config.dataDir, logger, backend: start._db, antiban, groupCache, messageCache });
    await start._goat.store.initFromBackend();
    await start._goat.load();
  }
  const goat = start._goat;
  if (!dashboardStarted) {
    dashboardStarted = true;
    startDashboard({ config, commands, startedAt, logger, getStatus: () => ({ warmup: antiban.inWarmup() }) });
    startTimers();
    if (config.autoLoadScripts?.enable) {
      for (const dir of ["scripts/cmds", "scripts/events"]) {
        try {
          fs.watch(dir, { recursive: false }, async () => {
            logger.info({ dir }, "autoLoadScripts: reload");
            await goat.load().catch((e) => logger.warn({ err: String(e) }, "reload failed"));
          });
        } catch {}
      }
    }
  }

  const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
  if (cachedWaVersion === undefined)
    cachedWaVersion = (await fetchLatestBaileysVersion().catch(() => ({}))).version || null;
  const agent = config.proxy ? new HttpsProxyAgent(config.proxy) : undefined;
  // syncFullHistory=false, markOnlineOnConnect=false, cachedGroupMetadata,
  // getMessage, shouldIgnoreJid(status/newsletter) — func/socket-config.js
  const sock = makeWASocket(buildSocketConfig({
    config, version: cachedWaVersion || undefined, agent, auth: state,
    logger: pino({ level: "silent" }), Browsers, groupCache, messageCache, msgRetryCounterCache,
  }));
  sock.__groupCache = groupCache;

  if (config.pairingNumber && !sock.authState.creds.registered) {
    const tryPair = async (n = 0) => {
      try {
        const code = await sock.requestPairingCode(config.pairingNumber);
        console.log(`\n🔑 Pairing code: ${code}\nWhatsApp > Linked devices > Link with phone number-এ এই code দাও।\n`);
      } catch (err) {
        logger.error({ err: String(err) }, "pairing code failed");
        if (n < 2) setTimeout(() => tryPair(n + 1), 30000); // pairing code বারবার চাওয়া = spam signal
      }
    };
    setTimeout(() => tryPair(), 3000);
  }

  goat.setSock(sock);
  sock.ev.on("creds.update", saveCreds);

  // restartListen: নির্দিষ্ট সময় পরপর connection restart (default off)
  if (config.restartListen?.enable) {
    setTimeout(() => {
      if (config.restartListen.logNoti) logger.info("restartListen: connection restart");
      restartListenPending = true;
      sock.end?.(new Error("restartListen"));
    }, config.restartListen.timeRestart || 3600000).unref?.();
  }

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr && !config.pairingNumber) {
      console.log("\n📱 WhatsApp দিয়ে এই QR scan করো (Linked devices):\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      reconnectTries = 0;
      consecutive440 = 0;
      if (!config.optionsWa?.updatePresence)
        sock.sendPresenceUpdate?.("unavailable").catch(() => {});
      if (antiban.inQuietPeriod())
        console.log(`⏳ নতুন pairing quiet period: আরো ${Math.ceil(antiban.quietRemainingMs() / 60000)} min কোনো reply যাবে না (anti-ban, config antiBan.newPairingQuietMinutes)`);
      console.log(`✅ ${getLang("login.online", config.botName, config.prefix)} — ${config.prefix}menu লিখে test করো।`);
      if (config.applyNickNameToProfile && config.nickNameBot) {
        sock.updateProfileName(config.nickNameBot).catch(() => {});
      }
      // database.autoSyncWhenStart: process-এ একবারই (reconnect-এ আবার না)
      if (!start._threadSynced) {
        start._threadSynced = true;
        syncThreadsOnStart({ sock, goat, config, logger }).catch((err) =>
          logger.warn({ err: String(err) }, "autoSyncWhenStart failed"));
      }
    }
    if (connection === "close") {
      const status = lastDisconnect?.error?.output?.statusCode;
      logger.warn({ status }, "connection closed");
      if (status === 440) consecutive440++; else consecutive440 = 0;
      const verdict = classifyDisconnect(status, consecutive440);
      // 401/402/403/406 logout/ban, বারবার 440 — reconnect করলে ban পাকা হয়
      if (status === DisconnectReason.loggedOut || verdict.action === "stop") {
        console.log(`❌ ${getLang("login.loggedOut", status)}`);
        notifyListenError(`WhatsApp bot logged out/banned (status ${status})`);
        process.exit(EXIT_FATAL); // supervisor/host restart করবে না — ban পাকা হবে
      }
      // autoRestartWhenListenError: in-process reconnect-এর বদলে পুরো process
      // restart (supervisor বা host ON_FAILURE দিয়ে)। autoReconnect on থাকলে
      // আগে সেটাই চেষ্টা হয়; limit শেষ হলে তখন process restart।
      const listenRestart = () => {
        notifyListenError("WhatsApp bot listen error — process restart");
        process.exit(config.autoRestartWhenListenError ? EXIT_LISTEN_RESTART : EXIT_FATAL);
      };
      if (!restartListenPending && !config.optionsWa?.autoReconnect && config.optionsWa?.autoReconnect !== undefined) {
        if (config.autoRestartWhenListenError) listenRestart();
        return;
      }
      const max = config.optionsWa?.reconnectMaxRetries ?? 10;
      if (!restartListenPending && reconnectTries >= max) {
        console.log("❌ Reconnect limit শেষ।");
        listenRestart();
      }
      let delay;
      if (restartListenPending) {
        // পরিকল্পিত restart: delayAfterStopListening পর, budget না খেয়ে
        restartListenPending = false;
        delay = config.restartListen?.delayAfterStopListening ?? 2000;
      } else {
        reconnectTries++;
        // exponential backoff + jitter: 5s, 10s, 20s... সর্বোচ্চ 5min
        const base = config.optionsWa?.reconnectBaseDelayMs || 5000;
        delay = Math.max(verdict.minDelayMs || 0, Math.min(base * 2 ** (reconnectTries - 1), 300000)) + Math.floor(Math.random() * 2000);
      }
      console.log(`🔄 ${getLang("login.reconnecting", status, Math.round(delay / 1000), reconnectTries, max)}`);
      setTimeout(() => start().catch((e) => logger.error(e)), delay);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      if (msg.key && msg.message) messageCache.put(msg.key, msg.message);
      await handleMessage({ sock, msg, commands, store, startedAt, logger, goat, antiban }).catch((err) =>
        logger.error({ err: String(err) }, "handleMessage failed")
      );
    }
  });

  sock.ev.on("group-participants.update", async (update) => {
    groupCache.invalidate(update.id);
    await handleGroupParticipants({ sock, update, store, logger, goat, antiban }).catch((err) =>
      logger.error({ err: String(err) }, "welcome failed")
    );
  });

  sock.ev.on("groups.update", async (updates) => {
    for (const u of updates || []) groupCache.invalidate(u.id);
    await handleGroupUpdate({ sock, updates, goat, logger }).catch((err) =>
      logger.error({ err: String(err) }, "group update failed"));
  });

  sock.ev.on("messages.reaction", async (reactions) => {
    for (const reaction of reactions || []) {
      await handleReaction({ sock, reaction, goat, logger }).catch((err) =>
        logger.error({ err: String(err) }, "reaction failed"));
    }
  });

  return sock;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch((err) => {
    console.error("Bot start হয়নি:", err);
    process.exit(1);
  });
}
