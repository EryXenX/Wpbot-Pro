import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { Readable } from "node:stream";

const SHIMS = {
  "fs-extra": () => import("fs-extra").then((m) => m.default),

  canvas: async () => {
    const napi = await import("@napi-rs/canvas");
    return {
      ...napi,
      createCanvas: (w, h, type) => {
        const c = napi.createCanvas(w, h);
        const orig = c.toBuffer.bind(c);
        c.toBuffer = (mime, ...rest) => orig(mime || "image/png", ...rest);
        c.createPNGStream = () => Readable.from([orig("image/png")]);
        return c;
      },
      registerFont: (fontPath, opts = {}) => {
        try { napi.GlobalFonts.registerFromPath(fontPath, opts.family); } catch {}
      },
    };
  },
};

export function decodeB64Assets(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) decodeB64Assets(full);
    else if (entry.name.endsWith(".b64")) {
      const target = full.slice(0, -4);
      if (!fs.existsSync(target)) {
        try { fs.writeFileSync(target, Buffer.from(fs.readFileSync(full, "utf8").trim(), "base64")); } catch {}
      }
    }
  }
}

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
          `require("${name}") — this package is not installed in the WhatsApp bot. ` +
            `Running npm install ${name} may make it work (canvas needs a native build).`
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

export async function loadGoatDir(dir, { ignore } = {}) {
  const ignoreSet = ignore instanceof Set ? ignore : new Set();
  decodeB64Assets(dir);
  const loaded = [];
  const errors = [];
  if (!fs.existsSync(dir)) return { loaded, errors };
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.endsWith(".js") || file.endsWith(".eg.js")) continue;
    if (ignoreSet.has(file.slice(0, -3).toLowerCase())) continue;
    const full = path.join(dir, file);
    try {
      const mod = await loadGoatFile(full);
      if (!mod?.config?.name) {
        errors.push({ file, error: "config.name missing" });
        continue;
      }
      loaded.push({ file, mod });
    } catch (err) {
      errors.push({ file, error: String(err?.message || err) });
    }
  }
  return { loaded, errors };
}
