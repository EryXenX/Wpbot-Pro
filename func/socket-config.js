// Baileys socket-এর anti-ban-safe config (নিজে লেখা)।
// গবেষণা (2026): Baileys default-এ syncFullHistory=true আর
// markOnlineOnConnect=true — নতুন নম্বর pairing-এর পরপরই full history
// sync + সবসময় online = ban trigger। Group-এ প্রতিটা sendMessage
// participant list fetch করে (cachedGroupMetadata না থাকলে) — Baileys
// FAQ অনুযায়ী এটাই group rate-limit/ban-এর প্রধান কারণ।
// ⚠️ তবু unofficial client-এ 100% ban-free guarantee সম্ভব না।

export class TtlCache {
  constructor({ ttlMs = 300000, max = 500, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs; this.max = max; this.now = now; this.map = new Map();
  }
  get(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (this.now() - e.ts > this.ttlMs) { this.map.delete(key); return undefined; }
    return e.value;
  }
  set(key, value) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { value, ts: this.now() });
    return value;
  }
  del(key) { this.map.delete(key); }
  // NodeCache-compatible surface (Baileys msgRetryCounterCache এটা চায়)
  delete(key) { return this.map.delete(key); }
  has(key) { return this.get(key) !== undefined; }
  close() { this.map.clear(); }
}

// Group metadata cache: sendMessage-এর participant fetch + handler-এর
// groupMetadata call দুটোই এখান দিয়ে গেলে WhatsApp-এ query অনেক কমে।
export class GroupMetadataCache {
  constructor({ ttlMs = 300000, now } = {}) { this.cache = new TtlCache({ ttlMs, now }); }
  async get(jid) { return this.cache.get(jid); }
  set(jid, meta) { if (jid && meta) this.cache.set(jid, meta); }
  invalidate(jid) { if (jid) this.cache.del(jid); }
  // cache miss হলে একবার fetch করে cache-এ রাখে
  async fetch(sock, jid) {
    const hit = this.cache.get(jid);
    if (hit) return hit;
    const meta = await sock.groupMetadata(jid);
    this.set(jid, meta);
    return meta;
  }
}

// পাঠানো/আসা message-এর content cache — getMessage callback-এর জন্য।
// Recipient decrypt fail করলে WhatsApp re-encrypt চায়; getMessage
// undefined দিলে retry loop হয়। কখনো "" (empty string) return না।
export class MessageCache {
  constructor({ max = 1000 } = {}) { this.max = max; this.map = new Map(); }
  _key(key) { return key ? `${key.remoteJid || ""}:${key.id || ""}` : ""; }
  put(key, message) {
    if (!key?.id || !message) return;
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(this._key(key), message);
  }
  async get(key) { return this.map.get(this._key(key)) || undefined; }
}

export function shouldIgnoreJid(jid) {
  // status/newsletter/broadcast process করা bot-এর কাজ না — অযথা
  // receipt/presence query বাড়ায়।
  return jid === "status@broadcast" || String(jid || "").endsWith("@newsletter")
    || String(jid || "").endsWith("@broadcast");
}

// Disconnect classification: কোন status-এ reconnect করলে ban পাকা হয়।
export function classifyDisconnect(status, consecutive440 = 0) {
  if ([401, 402, 403, 406].includes(status)) return { action: "stop", reason: "logout-or-ban" };
  if (status === 440) // connectionReplaced: অন্য session চলছে
    return consecutive440 >= 2
      ? { action: "stop", reason: "connection-replaced" }
      : { action: "reconnect", reason: "connection-replaced", minDelayMs: 60000 };
  if (status === 515) return { action: "reconnect", reason: "restart-required", minDelayMs: 2000 };
  return { action: "reconnect", reason: "transient" };
}

export function buildSocketConfig({ config, version, agent, auth, logger, Browsers,
  groupCache, messageCache, msgRetryCounterCache } = {}) {
  const gc = groupCache || new GroupMetadataCache();
  const mc = messageCache || new MessageCache();
  return {
    version,
    agent,
    fetchAgent: agent,
    auth,
    logger,
    printQRInTerminal: false,
    // Pairing-এর জন্য valid/logical browser লাগে; Ubuntu Chrome স্বাভাবিক।
    browser: Browsers.ubuntu(config?.raw?.whatsappAccount?.browserName || "Chrome"),
    // সবসময় online না — phone-এ notification-ও বন্ধ হয় না, সন্দেহও কম।
    markOnlineOnConnect: !!config?.optionsWa?.updatePresence,
    // Default true ছিল — pairing-এর পর full history টানা বন্ধ।
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid,
    generateHighQualityLinkPreview: false,
    cachedGroupMetadata: async (jid) => gc.get(jid),
    getMessage: async (key) => mc.get(key),
    // Reconnect-এ retry counter reset হলে undecryptable message
    // অনন্ত retry করে — process জুড়ে একই cache রাখো।
    msgRetryCounterCache: msgRetryCounterCache || new TtlCache({ ttlMs: 3600000, max: 2000 }),
    maxMsgRetryCount: 3,
    retryRequestDelayMs: 1000,
  };
}
