// GoatBot-Pro command/event ফাইল CommonJS (module.exports) — কোনো change
// ছাড়া load করার জন্য CJS wrapper-এ চালানো হয়। এই project ESM হলেও
// scripts/cmds আর scripts/events-এর .js ফাইল হুবহু GoatBot-এর মতোই থাকবে।
// .eg.js ফাইল GoatBot-এর মতোই skip হয়।

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// GoatBot-এ থাকা package যেগুলো এখানে নাই — load fail হলে কারণসহ report হবে
const SHIMS = {
  "fs-extra": () => import("fs-extra").then((m) => m.default),
};

export async function loadGoatFile(file) {
  const code = fs.readFileSync(file, "utf8");
  const baseRequire = createRequire(file);
  const shimCache = {};
  for (const name of Object.keys(SHIMS)) {
    if (code.includes(`require("${name}")`) || code.includes(`require('${name}')`)) {
      try { shimCache[name] = await SHIMS[name](); } catch {}
    }
  }
  const requireFn = (name) => {
    if (shimCache[name]) return shimCache[name];
    try {
      return baseRequire(name);
    } catch (err) {
      if (err.code === "MODULE_NOT_FOUND") {
        throw new Error(
          `require("${name}") — এই package WhatsApp bot-এ install করা নাই। ` +
            `npm install ${name} করলে চলতে পারে (canvas হলে native build লাগে)।`
        );
      }
      throw err;
    }
  };
  const module = { exports: {} };
  const wrapper = new Function(
    "exports", "require", "module", "__filename", "__dirname",
    `${code}\n//# sourceURL=${file}`
  );
  wrapper(module.exports, requireFn, module, file, path.dirname(file));
  return module.exports;
}

// একটা ফোল্ডারের সব GoatBot ফাইল load করে। একটা fail হলে বাকিগুলো চলবে,
// fail-এর list ফেরত আসবে (চুপচাপ বাদ না)।
export async function loadGoatDir(dir, { ignore } = {}) {
  const ignoreSet = ignore instanceof Set ? ignore : new Set();
  const loaded = [];
  const errors = [];
  if (!fs.existsSync(dir)) return { loaded, errors };
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.endsWith(".js") || file.endsWith(".eg.js")) continue;
    if (ignoreSet.has(file.slice(0, -3).toLowerCase())) continue; // autoLoadScripts ignore list
    const full = path.join(dir, file);
    try {
      const mod = await loadGoatFile(full);
      if (!mod?.config?.name) {
        errors.push({ file, error: "config.name নাই" });
        continue;
      }
      loaded.push({ file, mod });
    } catch (err) {
      errors.push({ file, error: String(err?.message || err) });
    }
  }
  return { loaded, errors };
}
