// GoatBot drop-in command-রা global.utils-এ যেসব helper ধরে নেয়, তার
// WhatsApp equivalent — নিজে লেখা, upstream code copy না।
import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// autoLoadScripts.ignoreCmds/ignoreEvents: "a.js, b" string বা array দুটোই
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

// getTime("DD/MM/YYYY HH:mm:ss") — config timeZone অনুযায়ী; format না দিলে timestamp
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

// convertTime(ms) -> "1d 2h 3m 4s" (শূন্য অংশ বাদ, সব শূন্য হলে "0s")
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

// Vietnamese/Bangla-বহির্ভূত accent সরানো (search/match-এর জন্য)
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

// URL থেকে stream (attachment পাঠানোর জন্য); pathSave দিলে ফাইলে লিখে path ফেরত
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

// logEvents sub-key gate: disableAll সবার ওপরে, key না থাকলে default on
export function shouldLog(logEvents, type) {
  if (!logEvents || logEvents.disableAll) return false;
  return logEvents[type] !== false;
}
