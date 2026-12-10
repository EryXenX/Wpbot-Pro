// GoatBot-Pro language system: languages/<code>.lang, key=text, %1 %2 placeholder।
// config.json-এর "language" field দিয়ে ভাষা বাছা হয়; key না পেলে en-এ fallback।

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

export function loadLang(code) {
  if (cache.has(code)) return cache.get(code);
  let data = {};
  try {
    data = parseLang(fs.readFileSync(path.join(langDir, `${code}.lang`), "utf8"));
  } catch {
    data = {};
  }
  cache.set(code, data);
  return data;
}

// getLang("handler.cooldown", 5) / getLang("key", [a, b])
export function getLang(key, ...args) {
  return getLangFor(config.language, key, ...args);
}

// Per-thread language (GoatBot threadData.data.lang)
export function getLangFor(code, key, ...args) {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  let text = loadLang(code || config.language)[key] ?? loadLang("en")[key] ?? key;
  flat.forEach((v, i) => {
    text = text.replaceAll(`%${i + 1}`, String(v ?? ""));
  });
  return text;
}

// GoatBot getTime("DD/MM/YYYY HH:mm:ss") — error template-এর জন্য
export function formatTime(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${p(date.getDate())}/${p(date.getMonth() + 1)}/${date.getFullYear()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}
