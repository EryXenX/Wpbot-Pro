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
import { config } from "./func/config.js";
import { loadCommands } from "./bot/commandLoader.js";
import { handleMessage, handleGroupParticipants, handleReaction, handleGroupUpdate } from "./bot/handler.js";
import { Store } from "./database/store.js";
import { GoatBotCompat } from "./bot/goatbot/index.js";
import { AntiBan } from "./func/antiban.js";
import { createDatabase } from "./database/database.js";
import { startDashboard } from "./dashboard/dashboard.js";
import { runSelfTest } from "./bot/selftest.js";
import { createLogger, printOnlineBanner } from "./logger/logger.js";
import { HttpsProxyAgent } from "https-proxy-agent";
import pino from "pino";
import { EXIT_FATAL, EXIT_LISTEN_RESTART } from "./func/supervisor.js";
import { syncThreadsOnStart } from "./func/thread-sync.js";
import { setPairingCode, setPairingStatus, setNeedsNumber, setMaskedNumber, setPairingError, clearPairingError, pairingState } from "./func/pairing-state.js";
import { normalizePhone, maskPhone } from "./func/phone.js";
import { buildSocketConfig, GroupMetadataCache, MessageCache, TtlCache, classifyDisconnect } from "./func/socket-config.js";

const logger = createLogger(config.logLevel, {}, config.timeZone);
const startedAt = Date.now();
const VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8")).version || "1.0.0"; }
  catch { return "1.0.0"; }
})();
const maskNumber = maskPhone;
const DISCONNECT_REASONS = {
  401: "logged out / session revoked",
  402: "payment required",
  403: "forbidden - account may be banned",
  406: "not acceptable",
  408: "connection timed out",
  411: "multi-device mismatch",
  428: "connection closed",
  440: "connection replaced by another session",
  500: "bad session",
  503: "service unavailable",
  515: "restart required",
};
function printBanner() {
  console.log("");
  console.log("==================================================");
  console.log(`  ${config.botName} v${VERSION}`);
  console.log("  WhatsApp Bot by EryXenX");
  console.log("==================================================");
  logger.info(`Prefix: ${config.prefix} | Language: ${config.language} | Timezone: ${config.timeZone}`);
}
let reconnectTries = 0;
let consecutive440 = 0;
let cachedWaVersion;
const groupCache = new GroupMetadataCache();
const messageCache = new MessageCache();
const msgRetryCounterCache = new TtlCache({ ttlMs: 3600000, max: 2000 });
let restartListenPending = false;
let dashboardStarted = false;
let currentSock = null;
let submittedNumber = "";

async function requestPairingFor(rawNumber, sock = currentSock) {
  const number = normalizePhone(rawNumber);
  if (!number) {
    setPairingError("Enter a valid WhatsApp number, for example 018XXXXXXXX or 88018XXXXXXXX");
    throw new Error("invalid pairing number");
  }
  clearPairingError();
  setMaskedNumber(number);
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const active = sock || currentSock;
    if (active?.authState?.creds?.registered) return;
    try {
      if (!active) throw new Error("socket not ready");
      logger.info(`Requesting pairing code for ${maskNumber(number)} (try ${attempt}/4)...`);
      const code = await Promise.race([
        active.requestPairingCode(number),
        new Promise((_, reject) => setTimeout(() => reject(new Error("pairing request timed out")), 20000)),
      ]);
      if (!code) throw new Error("empty pairing code");
      setPairingCode(code);
      logger.success(`Pairing code ready for ${maskNumber(number)} - enter it in WhatsApp > Linked devices > Link with phone number`);
      return code;
    } catch (err) {
      lastError = err;
      logger.warn(`Pairing code request failed (try ${attempt}/4): ${err?.message || err}`);
      if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
  }
  submittedNumber = "";
  setPairingError("Pairing code request failed. Check the number and try again.");
  throw lastError || new Error("pairing request failed");
}
let timersStarted = false;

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
    logger.warn(`Listen-error notification failed: ${err}`);
  }
}

function startTimers() {
  if (timersStarted) return;
  timersStarted = true;
  const t = config.autoRestart?.time;
  if (typeof t === "number" && t > 0) {
    setTimeout(() => process.exit(0), t).unref?.();
    logger.info(`Auto-restart scheduled in ${Math.round(t / 60000)} min`);
  } else if (typeof t === "string" && /^\S+ \S+ \* \* \*$/.test(t.trim())) {
    const [m, h] = t.trim().split(/\s+/).map(Number);
    const check = () => {
      const now = new Date(new Date().toLocaleString("en-US", { timeZone: config.timeZone }));
      if (now.getHours() === h && now.getMinutes() === m) process.exit(0);
    };
    setInterval(check, 30000).unref?.();
    logger.info(`Auto-restart scheduled daily (${t})`);
  }
  const ping = async (url) => {
    try {
      await fetch(url);
    } catch {}
  };
  const onRender = !!(process.env.RENDER || process.env.RENDER_EXTERNAL_URL || process.env.RENDER_EXTERNAL_HOSTNAME);
  if (config.keepAlive?.enable || onRender) {
    const url =
      config.keepAlive?.url ||
      (process.env.RENDER_EXTERNAL_URL
        ? process.env.RENDER_EXTERNAL_URL.replace(/\/$/, "") + (config.keepAlive?.path || "/health")
        : process.env.RENDER_EXTERNAL_HOSTNAME
          ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}${config.keepAlive?.path || "/health"}`
          : "");
    if (url) {
      const minutes = Math.min(config.keepAlive?.interval || 10, 10);
      setTimeout(() => ping(url), 60000).unref?.();
      setInterval(() => ping(url), minutes * 60000).unref?.();
      logger.info(`Keep-alive self-ping every ${minutes} min`);
    }
  }
  const uptimeUrl = config.autoUptime?.url || process.env.API_SERVER_EXTERNAL ||
    (process.env.REPL_SLUG && process.env.REPL_OWNER ? `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co` : "");
  if (config.autoUptime?.enable && uptimeUrl) {
    setInterval(() => ping(uptimeUrl), (config.autoUptime.timeInterval || 180) * 1000).unref?.();
  }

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
  if (!start._banner) {
    start._banner = true;
    printBanner();
  }
  if (!start._locked) {
    start._locked = true;
    try {
      const pidFile = ".bot.pid";
      const old = Number(fs.readFileSync(pidFile, "utf8")) || 0;
      if (old && old !== process.pid) { try { process.kill(old, 0); logger.error(`Bot already running (pid ${old}) - stop it first`); process.exit(EXIT_FATAL); } catch {} }
      fs.writeFileSync(pidFile, String(process.pid));
      process.on("exit", () => { try { fs.unlinkSync(pidFile); } catch {} });
    } catch {}

    try {
      const custom = await import("./bot/custom.js");
      await custom.default?.({ config, logger });
    } catch (err) { logger.warn(`bot/custom.js failed: ${err}`); }
  }
  const commands = await loadCommands();
  const nativeNames = new Set([...commands.values()].map((c) => c.config.name.toLowerCase()));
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
  const scriptNamesAll = new Set([...goat.commands.values()].map((m) => m.config.name.toLowerCase()));
  const totalCommands = nativeNames.size + scriptNamesAll.size;
  if (!start._summary) {
    start._summary = true;
    const scriptNames = new Set([...goat.commands.values()].map((m) => m.config.name.toLowerCase()));
    const unique = new Set([...nativeNames, ...scriptNames]).size;
    const total = nativeNames.size + scriptNames.size;
    logger.success(`Commands loaded: ${total} (${nativeNames.size} native + ${scriptNames.size} scripts${unique < total ? `, ${unique} unique names` : ""})`);
    logger.success(`Events loaded: ${goat.eventCommands.size}`);
    if (goat.loadErrors?.length) logger.warn(`${goat.loadErrors.length} script(s) failed to load - see warnings above`);
    const h = config.humanizer || {};
    const delaySec = h.enable === false ? "" : ` (reply delay ${(h.delayMs || 0) / 1000}-${((h.delayMs || 0) + (h.delayJitterMs || 0)) / 1000}s)`;
    logger.info(`Anti-ban: ${config.antiBan?.enable === false ? "OFF" : `ON (warmup ${config.antiBan?.warmup?.days ?? 7}d, quiet ${config.antiBan?.newPairingQuietMinutes ?? 0}min)`} | Humanizer: ${h.enable === false ? "OFF" : `ON${delaySec}`}`);
  }
  if (!dashboardStarted) {
    dashboardStarted = true;
    const dashServer = startDashboard({ config, commands, commandCount: totalCommands, eventCount: goat.eventCommands.size, startedAt, logger, getStatus: () => ({ warmup: antiban.inWarmup() }),
      onSelfTest: async () => runSelfTest({ sock: currentSock, commands, store, startedAt, logger, goat, antiban, handleMessage, handleReaction }),
      onPairingNumber: async (number) => {
        submittedNumber = normalizePhone(number);
        setMaskedNumber(submittedNumber);
        await requestPairingFor(submittedNumber);
      } });
    if (!dashServer) logger.info("Dashboard/health: OFF (set PORT env or enable dashBoard in config.json)");
    startTimers();
    if (config.autoLoadScripts?.enable) {
      for (const dir of ["scripts/cmds", "scripts/events"]) {
        try {
          fs.watch(dir, { recursive: false }, async () => {
            logger.info(`Scripts changed in ${dir} - reloading`);
            await goat.load().catch((e) => logger.warn(`Script reload failed: ${e}`));
          });
        } catch {}
      }
    }
  }

  const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
  if (state.creds.registered) {
    const me = maskNumber(state.creds.me?.id);
    logger.success(`Session found: saved login${me ? ` (${me})` : ""}`);
  } else {
    logger.warn("Session: none - waiting for pairing/QR login");
  }
  if (cachedWaVersion === undefined) {
    cachedWaVersion = await Promise.race([
      fetchLatestBaileysVersion().then((r) => r.version || null).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);
  }
  const agent = config.proxy ? new HttpsProxyAgent(config.proxy) : undefined;

  const sock = makeWASocket(buildSocketConfig({
    config, version: cachedWaVersion || undefined, agent, auth: state,
    logger: pino({ level: "silent" }), Browsers, groupCache, messageCache, msgRetryCounterCache,
  }));
  sock.__groupCache = groupCache;
  currentSock = sock;

  const pairNumber = config.pairingNumber || submittedNumber;
  if (pairNumber && !sock.authState.creds.registered) {
    setMaskedNumber(pairNumber);
    logger.info(`Pairing number set (${maskNumber(pairNumber)}) - requesting pairing code...`);
    setTimeout(() => requestPairingFor(pairNumber, sock).catch((err) =>
      logger.error(`Pairing code request failed: ${err?.message || err} - open the live link and enter the number again`)), 3000);
  } else if (!sock.authState.creds.registered) {
    setNeedsNumber(true);
    logger.warn("Waiting for pairing: open the live link and enter the WhatsApp number to get a pairing code");
  }

  goat.setSock(sock);
  sock.ev.on("creds.update", saveCreds);

  if (config.restartListen?.enable) {
    setTimeout(() => {
      if (config.restartListen.logNoti) logger.info("Scheduled connection restart (restartListen)");
      restartListenPending = true;
      sock.end?.(new Error("restartListen"));
    }, config.restartListen.timeRestart || 3600000).unref?.();
  }

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr && !config.pairingNumber && !submittedNumber && !pairingState.needsNumber) {
      logger.info("Scan this QR with WhatsApp > Linked devices:");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "connecting") logger.info("Connecting to WhatsApp...");
    if (connection === "open") {
      setPairingStatus("connected");
      reconnectTries = 0;
      consecutive440 = 0;
      if (!config.optionsWa?.updatePresence)
        sock.sendPresenceUpdate?.("unavailable").catch(() => {});
      if (antiban.inQuietPeriod())
        logger.warn(`New pairing quiet period: no replies for another ${Math.ceil(antiban.quietRemainingMs() / 60000)} min (anti-ban)`);
      const me = maskNumber(sock.user?.id);
      if (!start._bannerShown) {
        start._bannerShown = true;
        printOnlineBanner(config.botName);
      }
      logger.success(`Connected: ${config.botName} is online${me ? ` (${me})` : ""} - type ${config.prefix}menu to test`);
      if (config.applyNickNameToProfile && config.nickNameBot) {
        sock.updateProfileName(config.nickNameBot).catch(() => {});
      }

      if (!start._threadSynced) {
        start._threadSynced = true;
        syncThreadsOnStart({ sock, goat, config, logger }).catch((err) =>
          logger.warn(`Thread sync on start failed: ${err}`));
      }
    }
    if (connection === "close") {
      setPairingStatus("waiting");
      const status = lastDisconnect?.error?.output?.statusCode;
      logger.warn(`Connection closed (status ${status ?? "unknown"}${DISCONNECT_REASONS[status] ? `: ${DISCONNECT_REASONS[status]}` : ""})`);
      if (status === 440) consecutive440++; else consecutive440 = 0;
      const verdict = classifyDisconnect(status, consecutive440);

      if (status === DisconnectReason.loggedOut || verdict.action === "stop") {
        logger.error(`Logged out / banned (status ${status}) - bot stopped. Delete the session folder and pair again with a working number.`);
        notifyListenError(`WhatsApp bot logged out/banned (status ${status})`);
        process.exit(EXIT_FATAL);
      }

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
        logger.error(`Reconnect limit reached (${max} tries) - restarting process`);
        listenRestart();
      }
      let delay;
      if (restartListenPending) {

        restartListenPending = false;
        delay = config.restartListen?.delayAfterStopListening ?? 2000;
      } else {
        reconnectTries++;

        const base = config.optionsWa?.reconnectBaseDelayMs || 5000;
        delay = Math.max(verdict.minDelayMs || 0, Math.min(base * 2 ** (reconnectTries - 1), 300000)) + Math.floor(Math.random() * 2000);
      }
      logger.warn(`Reconnecting in ${Math.round(delay / 1000)}s (try ${reconnectTries}/${max})...`);
      setTimeout(() => start().catch((e) => logger.error(`Reconnect failed: ${e}`)), delay);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      if (msg.key && msg.message) messageCache.put(msg.key, msg.message);
      await handleMessage({ sock, msg, commands, store, startedAt, logger, goat, antiban }).catch((err) =>
        logger.error(`Message handling failed: ${err}`)
      );
    }
  });

  sock.ev.on("group-participants.update", async (update) => {
    groupCache.invalidate(update.id);
    await handleGroupParticipants({ sock, update, store, logger, goat, antiban }).catch((err) =>
      logger.error(`Welcome/group event failed: ${err}`)
    );
  });

  sock.ev.on("groups.update", async (updates) => {
    for (const u of updates || []) groupCache.invalidate(u.id);
    await handleGroupUpdate({ sock, updates, goat, logger }).catch((err) =>
      logger.error(`Group update failed: ${err}`));
  });

  sock.ev.on("messages.reaction", async (reactions) => {
    for (const reaction of reactions || []) {
      await handleReaction({ sock, reaction, goat, logger }).catch((err) =>
        logger.error(`Reaction handling failed: ${err}`));
    }
  });

  return sock;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch((err) => {
    logger.error(`Bot failed to start: ${err?.stack || err}`);
    process.exit(1);
  });
}
