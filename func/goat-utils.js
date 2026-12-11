// WhatsApp equivalents of the helpers GoatBot drop-in commands assume in global.utils —
// self-written, not copied upstream code.
import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// autoLoadScripts.ignoreCmds/ignoreEvents: both "a.js, b" string and array
export function parseIgnoreList(value) {
  const items = Array.isArray(value) ? value : String(value || "").split(",");
  return new Set(items.map((s) => String(s).trim().toLowerCase().replace(/\.js$/, "")).filter(Boolean));
}

export function splitPage(arr, size) {
  const pages = [];
  const n = Math.max(1, Number(size) || 1);
  for (let i = 0; i < arr.length; i += n) pages.push(arr.slice(i, i + n));
  return pages;
}

// getTime("DD/MM/YYYY HH:mm:ss") — per config timeZone; timestamp if no format given
export function getTime(format, timeZone = "Asia/Dhaka", date = new Date()) {
  if (!format) return date.getTime();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(date).map((p) => [p.type, p.value])
  );
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return String(format)
    .replaceAll("YYYY", parts.year).replaceAll("MM", parts.month).replaceAll("DD", parts.day)
    .replaceAll("HH", hour).replaceAll("mm", parts.minute).replaceAll("ss", parts.second);
}

// convertTime(ms) -> "1d 2h 3m 4s" (zero parts omitted, "0s" if all zero)
export function convertTime(ms) {
  let sec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const d = Math.floor(sec / 86400); sec %= 86400;
  const h = Math.floor(sec / 3600); sec %= 3600;
  const m = Math.floor(sec / 60); const s = sec % 60;
  const out = [[d, "d"], [h, "h"], [m, "m"], [s, "s"]].filter(([v]) => v > 0).map(([v, u]) => `${v}${u}`);
  return out.length ? out.join(" ") : "0s";
}

export function randomString(length = 10) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length: Math.max(0, Number(length) || 0) },
    () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export function randomNumber(min, max) {
  const lo = Math.ceil(Number(min) || 0), hi = Math.floor(Number(max) || 0);
  return hi <= lo ? lo : lo + Math.floor(Math.random() * (hi - lo + 1));
}

// Strip accents outside Vietnamese/Bangla (for search/match)
export function removeVietnameseTones(str) {
  return String(str || "")
    .replaceAll("đ", "d").replaceAll("Đ", "D")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function isURL(str) {
  try { return ["http:", "https:"].includes(new URL(String(str)).protocol); }
  catch { return false; }
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, Number(ms) || 0)));

export const escapeRegex = (str) => String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Stream from URL (for sending attachments); if pathSave given, write to file and return path
export async function getStreamFromURL(url, pathSave, fetchFn = fetch) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`getStreamFromURL: HTTP ${res.status} ${url}`);
  const stream = Readable.fromWeb(res.body);
  if (!pathSave) return stream;
  await pipeline(stream, fs.createWriteStream(pathSave));
  return pathSave;
}

export async function downloadFile(url, dest, fetchFn = fetch) {
  return getStreamFromURL(url, dest, fetchFn);
}

// logEvents sub-key gate: disableAll above all, default on if key missing
export function shouldLog(logEvents, type) {
  if (!logEvents || logEvents.disableAll) return false;
  return logEvents[type] !== false;
}

// ---- remaining helpers drop-in commands destructure (2026-12-11 audit) ----

// findUid: instead of a Facebook profile link, extract the WhatsApp number —
// "+8801...", "@8801...", "wa.me/8801...", "8801...@s.whatsapp.net" -> digits
export async function findUid(input) {
  const s = String(input || "").trim();
  const wa = s.match(/(?:wa\.me\/|phone=)(\+?\d[\d\s-]*)/i);
  const raw = wa ? wa[1] : s.replace(/^@/, "").replace(/@.*$/, "");
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : null;
}

export function getExtFromUrl(url) {
  try {
    const ext = new URL(String(url)).pathname.split(".").pop() || "";
    return /^[A-Za-z0-9]{1,10}$/.test(ext) && ext !== String(url) ? ext.toLowerCase() : "";
  } catch {
    const m = String(url || "").split(/[?#]/)[0].match(/\.([A-Za-z0-9]{1,10})$/);
    return m ? m[1].toLowerCase() : "";
  }
}

// Strip own home/cwd path from stack/error (for eval/cmd error messages)
export function removeHomeDir(str) {
  let out = String(str ?? "");
  for (const base of [process.cwd(), process.env.HOME].filter(Boolean)) {
    out = out.split(base + "/").join("").split(base).join(".");
  }
  return out;
}

// log function + log.dev/.error/.warn/.info/.success (cmd.js uses log.dev)
export function makeLog(logger = console) {
  const write = (level) => (...a) => (logger[level] || logger.log || console.log).call(logger, "[goatbot]", ...a);
  const log = write("log");
  log.dev = write("log"); log.info = write("log");
  log.warn = write("warn"); log.error = write("error"); log.success = write("log");
  return log;
}

// Progress log in loading.info("PACKAGE", msg) style
export const loading = {
  info: (tag, ...a) => console.log(`[${tag}]`, ...a),
  warn: (tag, ...a) => console.warn(`[${tag}]`, ...a),
  error: (tag, ...a) => console.error(`[${tag}]`, ...a),
  success: (tag, ...a) => console.log(`[${tag}]`, ...a),
};

// attachment list -> stream list (for url attachments; WhatsApp
// media attachment compat layer downloads and returns buffer itself)
export async function getStreamsFromAttachment(attachments, fetchFn = fetch) {
  const out = [];
  for (const att of attachments || []) {
    if (!att) continue;
    if (Buffer.isBuffer(att) || typeof att?.pipe === "function") { out.push(att); continue; }
    const url = typeof att === "string" ? att : att.url;
    if (!url) throw new Error("getStreamsFromAttachment: attachment has no url (WhatsApp media download needed)");
    out.push(await getStreamFromURL(url, null, fetchFn));
  }
  return out;
}

// uploadImgbb(source, "url"?) -> imgbb data ({image:{url},...});
// Clear error without env IMGBB_API_KEY, no fake url
export async function uploadImgbb(source, type, { apiKey = process.env.IMGBB_API_KEY, fetchFn = fetch } = {}) {
  if (!apiKey) throw new Error("uploadImgbb: env IMGBB_API_KEY missing — cannot upload to imgbb");
  const form = new FormData();
  if (type === "url" || /^https?:\/\//.test(String(source))) {
    form.append("image", String(source));
  } else if (Buffer.isBuffer(source)) {
    form.append("image", source.toString("base64"));
  } else if (typeof source === "string" && fs.existsSync(source)) {
    form.append("image", fs.readFileSync(source).toString("base64"));
  } else {
    form.append("image", String(source)); // assumed base64
  }
  const res = await fetchFn(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
    { method: "POST", body: form });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) throw new Error(`uploadImgbb: HTTP ${res.status} ${json?.error?.message || ""}`.trim());
  return json.data;
}

// Dead/unknown external service — clear error instead of fake success
export async function uploadZippyshare() {
  throw new Error("uploadZippyshare: Zippyshare has shut down — this upload is not available in the WhatsApp bot (use uploadImgbb with IMGBB_API_KEY)");
}
export async function getPrboxx() {
  throw new Error("getPrboxx: this external service is not available in the WhatsApp bot");
}
export class GoatBotApis {
  constructor(apiKey) {
    this.apiKey = apiKey;
    return new Proxy(this, {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => { throw new Error(`GoatBotApis.${String(prop)}: GoatBot API service not available in WhatsApp bot`); };
      },
    });
  }
}
