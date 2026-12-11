// GoatBot-Pro-style config.json system — all settings in config.json,
// credentials/secrets only in environment variables (never hardcode them).
// Env values override config.json (for Railway Variables).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  } catch {
    return fallback;
  }
}

export const rawConfig = readJson("config.json", {});
export const configCommands = readJson("configCommands.json", {
  commandBanned: {},
  envGlobal: {},
  envCommands: {},
  envEvents: {},
});

function list(value) {
  if (Array.isArray(value)) return value.map((s) => String(s).replace(/\D/g, "")).filter(Boolean);
  return String(value || "")
    .split(",")
    .map((s) => s.trim().replace(/\D/g, ""))
    .filter(Boolean);
}
const bool = (v, dflt) =>
  v == null || v === "" ? dflt : !["0", "false", "no", "off"].includes(String(v).toLowerCase());

const c = rawConfig;
export const config = {
  raw: c,
  configCommands,
  prefix: process.env.PREFIX || c.prefix || "/",
  botName: process.env.BOT_NAME || c.nickNameBot || "Wpbot-Pro",
  nickNameBot: c.nickNameBot || process.env.BOT_NAME || "Wpbot-Pro",
  applyNickNameToProfile: !!c.applyNickNameToProfile,
  language: process.env.LANGUAGE || c.language || "en",
  timeZone: c.timeZone || "Asia/Dhaka",
  antiInbox: bool(process.env.ANTI_INBOX, !!c.antiInbox),
  autoseen: c.autoseen || { enable: false }, // default off: instant blue tick on every message is an anti-ban red flag
  events: c.events || { antileave: true, checkwarn: true, logsbot: true },
  enableTypingIndicator: c.enableTypingIndicator !== false,
  humanizer: c.humanizer || { enable: true, delayMs: 1200, delayJitterMs: 1800, cooldownMs: 5500, perCommand: true, maxPerMinute: 20 },
  antiBan: c.antiBan || { enable: true },
  noPrefix: c.noPrefix || { enable: false },
  adminOnly: c.adminOnly || { enable: false, ignoreCommand: [] },
  ownerNumbers: list(process.env.OWNER_NUMBERS || c.adminBot),
  adminBot: list(process.env.OWNER_NUMBERS || c.adminBot),
  reactUnsend: c.reactUnsend || { enable: false, onlyAdmin: true, emojis: [] },
  whiteListMode: { enable: !!c.whiteListMode?.enable, whiteListIds: list(c.whiteListMode?.whiteListIds) },
  whiteListModeThread: {
    enable: !!c.whiteListModeThread?.enable,
    whiteListThreadIds: (c.whiteListModeThread?.whiteListThreadIds || []).filter(Boolean),
  },
  database: {
    type: (process.env.DATABASE_TYPE || c.database?.type || "sqlite").toLowerCase(),
    uriMongodb: process.env.MONGODB_URI || "",
    autoSyncWhenStart: !!c.database?.autoSyncWhenStart,
    autoRefreshThreadInfoFirstTime: c.database?.autoRefreshThreadInfoFirstTime !== false,
  },
  dashBoard: c.dashBoard || { enable: false, port: 12001 },
  dashboardToken: process.env.DASHBOARD_TOKEN || "",
  serverUptime: {
    ...(c.serverUptime || { enable: false, port: 3001 }),
    socket: {
      ...(c.serverUptime?.socket || {}),
      // put the secret in env instead of hardcoding it in config; env wins if set
      verifyToken: process.env.UPTIME_SOCKET_TOKEN || c.serverUptime?.socket?.verifyToken || "",
    },
  },
  autoRestart: c.autoRestart || { time: null },
  autoUptime: c.autoUptime || { enable: false },
  keepAlive: c.keepAlive || { enable: false },
  autoLoadScripts: c.autoLoadScripts || { enable: false, ignoreCmds: "", ignoreEvents: "" },
  autoReloginWhenChangeAccount: !!c.autoReloginWhenChangeAccount,
  autoRestartWhenListenError: c.autoRestartWhenListenError !== false,
  restartListen: c.restartListen || { enable: false },
  notiWhenListenError: c.notiWhenListenError || {},
  hideNotiMessage: c.hideNotiMessage || {},
  logEvents: c.logEvents || {},
  optionsWa: c.optionsWa || {},
  selfListen: bool(process.env.SELF_LISTEN, c.optionsWa?.selfListen !== false),
  // GoatBot optionsFca.selfListenEvent: false = events caused by the bot itself
  // (its own add/remove/reaction) won't enter handlers; default true
  selfListenEvent: bool(process.env.SELF_LISTEN_EVENT, c.optionsWa?.selfListenEvent !== false),
  sessionDir: process.env.SESSION_DIR || "./session",
  dataDir: process.env.DATA_DIR || "./data",
  pairingNumber: (process.env.PAIRING_NUMBER || c.whatsappAccount?.pairingNumber || "").replace(/\D/g, ""),
  proxy: process.env.HTTPS_PROXY || process.env.https_proxy || c.whatsappAccount?.proxy || null,
  logLevel: process.env.LOG_LEVEL || c.optionsWa?.logLevel || "info",
};

export function isOwner(jid) {
  const number = String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
  return config.ownerNumbers.includes(number);
}
