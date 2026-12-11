const LEVELS = { trace: 10, debug: 20, info: 30, success: 30, log: 30, warn: 40, error: 50, fatal: 60, silent: 100 };
const TAGS = { trace: "TRACE", debug: "DEBUG", info: " INFO", success: "  OK ", log: " INFO", warn: " WARN", error: "ERROR", fatal: "FATAL" };
const COLORS = { trace: 90, debug: 90, info: 36, success: 32, log: 36, warn: 33, error: 31, fatal: 31 };
const SECRET_KEY = /token|password|secret|cookie|credential|authorization|uri|pairingnumber/i;

function maskValue(key, value) {
  if (SECRET_KEY.test(String(key))) return "***";
  const text = String(value);
  const jid = text.match(/^(\d{7,15})(?::\d+)?@(?:s\.whatsapp\.net|lid|g\.us)$/);
  if (jid) return `${jid[1].slice(0, 4)}*****${jid[1].slice(-2)}`;
  if (/^\d{10,15}$/.test(text) && /number|sender|jid|phone|owner|admin/i.test(String(key)))
    return `${text.slice(0, 4)}*****${text.slice(-2)}`;
  return text;
}

function formatFields(obj) {
  const parts = [];
  for (const [key, value] of Object.entries(obj || {})) {
    if (value === undefined || value === null || value === "") continue;
    const shown = Array.isArray(value)
      ? value.map((v) => maskValue(key, v)).join(",")
      : typeof value === "object"
        ? JSON.stringify(value)
        : maskValue(key, value);
    parts.push(`${key}=${shown}`);
  }
  return parts.length ? ` (${parts.join(" ")})` : "";
}

const MAX_LOG_LINES = 200;
const logBuffer = [];

export function redactLogLine(line) {
  return String(line)
    .replace(/(\d{7,15})(?::\d+)?@(?:s\.whatsapp\.net|lid|g\.us)/g, (m, n) => `${n.slice(0, 4)}*****${n.slice(-2)}`)
    .replace(/\b\d{10,15}\b/g, (n) => `${n.slice(0, 4)}*****${n.slice(-2)}`)
    .replace(/(pairing code[:\s]+)[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}/gi, "$1********")
    .replace(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/g, "********");
}

export function pushLogLine(line) {
  logBuffer.push(redactLogLine(line));
  if (logBuffer.length > MAX_LOG_LINES) logBuffer.splice(0, logBuffer.length - MAX_LOG_LINES);
}

export function getRecentLogs(limit = 50) {
  return logBuffer.slice(-Math.max(1, Math.min(limit, MAX_LOG_LINES)));
}

export const ONLINE_BANNER = [
  "███████╗██████╗░██╗░░░██╗██╗░░██╗███████╗███╗░░██╗██╗░░██╗",
  "██╔════╝██╔══██╗╚██╗░██╔╝╚██╗██╔╝██╔════╝████╗░██║╚██╗██╔╝",
  "█████╗░░██████╔╝░╚████╔╝░░╚███╔╝░█████╗░░██╔██╗██║░╚███╔╝░",
  "██╔══╝░░██╔══██╗░░╚██╔╝░░░██╔██╗░██╔══╝░░██║╚████║░██╔██╗░",
  "███████╗██║░░██║░░░██║░░░██╔╝╚██╗███████╗██║░╚███║██╔╝╚██╗",
  "╚══════╝╚═╝░░╚═╝░░░╚═╝░░░╚═╝░░╚═╝╚══════╝╚═╝░░╚══╝╚═╝░░╚═╝",
].join("\n");

export function printOnlineBanner(botName = "Wpbot-Pro") {
  for (const line of ONLINE_BANNER.split("\n")) {
    console.log(line);
    pushLogLine(line);
  }
  const online = `${botName} is online - bot connected successfully`;
  console.log(online);
  pushLogLine(online);
}

function timeNow(timeZone) {
  try {
    return new Date().toLocaleTimeString("en-GB", { hour12: false, timeZone: timeZone || undefined });
  } catch {
    return new Date().toLocaleTimeString("en-GB", { hour12: false });
  }
}

export function createLogger(level = "info", bindings = {}, timeZone = "") {
  const min = LEVELS[String(level).toLowerCase()] ?? LEVELS.info;
  const write = (name) => (...args) => {
    if ((LEVELS[name] ?? 30) < min) return;
    let fields = { ...bindings };
    let message = "";
    const rest = [];
    for (const arg of args) {
      if (arg instanceof Error) {
        if (!message) message = arg.message;
        else rest.push(arg.message);
        if (name === "error" || name === "fatal") fields.err = arg.message;
      } else if (arg && typeof arg === "object" && !Array.isArray(arg)) {
        fields = { ...fields, ...arg };
        if (arg.err instanceof Error) fields.err = arg.err.message;
      } else if (!message) {
        message = String(arg);
      } else {
        rest.push(String(arg));
      }
    }
    if (rest.length) message = [message, ...rest].filter(Boolean).join(" ");
    if (!message && fields.err) message = String(fields.err);
    const tag = TAGS[name] || " INFO";
    const plain = `[${timeNow(timeZone)}] [${tag}] ${message}${formatFields(fields)}`;
    pushLogLine(plain);
    const out = name === "error" || name === "fatal" ? console.error : name === "warn" ? console.warn : console.log;
    if (process.stdout.isTTY) out(`\x1b[${COLORS[name] || 36}m${plain}\x1b[0m`);
    else out(plain);
  };
  const logger = {
    level,
    trace: write("trace"),
    debug: write("debug"),
    info: write("info"),
    success: write("success"),
    log: write("log"),
    warn: write("warn"),
    error: write("error"),
    fatal: write("fatal"),
    child: (extra = {}) => createLogger(level, { ...bindings, ...extra }, timeZone),
  };
  return logger;
}
export default createLogger;
