// Anti-ban-safe config for the Baileys socket (self-written).
// Research (2026): Baileys defaults syncFullHistory=true and
// markOnlineOnConnect=true — full history sync right after pairing a new number
// + always online = ban trigger. Every group sendMessage
// fetches the participant list (if cachedGroupMetadata absent) — per Baileys
// FAQ this is the main cause of group rate-limit/ban.
// ⚠️ Still, no 100% ban-free guarantee possible on an unofficial client.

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
  // NodeCache-compatible surface (Baileys msgRetryCounterCache wants this)
  delete(key) { return this.map.delete(key); }
  has(key) { return this.get(key) !== undefined; }
  close() { this.map.clear(); }
}

// Group metadata cache: if both sendMessage's participant fetch and handler's
// groupMetadata calls go through here, WhatsApp queries drop a lot.
export class GroupMetadataCache {
  constructor({ ttlMs = 300000, now } = {}) { this.cache = new TtlCache({ ttlMs, now }); }
  async get(jid) { return this.cache.get(jid); }
  set(jid, meta) { if (jid && meta) this.cache.set(jid, meta); }
  invalidate(jid) { if (jid) this.cache.del(jid); }
  // on cache miss, fetch once and store in cache
  async fetch(sock, jid) {
    const hit = this.cache.get(jid);
    if (hit) return hit;
    const meta = await sock.groupMetadata(jid);
    this.set(jid, meta);
    return meta;
  }
}

// Content cache of sent/received messages — for the getMessage callback.
// If recipient decrypt fails, WhatsApp asks to re-encrypt; returning
// undefined from getMessage causes a retry loop. Never return "" (empty string).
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
  // Processing status/newsletter/broadcast is not the bot's job — needlessly
  // increases receipt/presence queries.
  return jid === "status@broadcast" || String(jid || "").endsWith("@newsletter")
    || String(jid || "").endsWith("@broadcast");
}

// Disconnect classification: on which status reconnecting makes the ban permanent.
export function classifyDisconnect(status, consecutive440 = 0) {
  if ([401, 402, 403, 406].includes(status)) return { action: "stop", reason: "logout-or-ban" };
  if (status === 440) // connectionReplaced: another session is running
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
    // Pairing needs a valid/logical browser; Ubuntu Chrome is normal.
    browser: Browsers.ubuntu(config?.raw?.whatsappAccount?.browserName || "Chrome"),
    // Not always online — phone notifications don't stop, and less suspicion.
    markOnlineOnConnect: !!config?.optionsWa?.updatePresence,
    // Default was true — stop pulling full history after pairing.
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid,
    generateHighQualityLinkPreview: false,
    cachedGroupMetadata: async (jid) => gc.get(jid),
    getMessage: async (key) => mc.get(key),
    // If retry counter resets on reconnect, undecryptable messages
    // retry forever — keep the same cache for the whole process.
    msgRetryCounterCache: msgRetryCounterCache || new TtlCache({ ttlMs: 3600000, max: 2000 }),
    maxMsgRetryCount: 3,
    retryRequestDelayMs: 1000,
  };
}
