import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";

const langDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "languages");
const cache = new Map();

export function parseLang(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).replace(/\\n/g, "\n");
  }
  return out;
}

export function normalizeLangCode(code) {
  const c = String(code || "").trim().toLowerCase();
  return /^[a-z]{2,3}(-[a-z]{2})?$/.test(c) ? c : null;
}

export function availableLanguages() {
  try {
    return fs.readdirSync(langDir)
      .filter((f) => f.endsWith(".lang"))
      .map((f) => f.slice(0, -5))
      .sort();
  } catch {
    return ["en"];
  }
}

export function loadLang(code) {
  const safe = normalizeLangCode(code);
  if (!safe) return {};
  if (cache.has(safe)) return cache.get(safe);
  let data = {};
  try {
    data = parseLang(fs.readFileSync(path.join(langDir, `${safe}.lang`), "utf8"));
  } catch {
    data = {};
  }
  cache.set(safe, data);
  return data;
}

export function getLang(key, ...args) {
  return getLangFor(config.language, key, ...args);
}

export function getLangFor(code, key, ...args) {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  let text = loadLang(code || config.language)[key] ?? loadLang("en")[key] ?? key;
  flat.forEach((v, i) => {
    text = text.replaceAll(`%${i + 1}`, String(v ?? ""));
  });
  return text;
}

export function formatTime(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${p(date.getDate())}/${p(date.getMonth() + 1)}/${date.getFullYear()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}
