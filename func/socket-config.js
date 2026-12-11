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

  delete(key) { return this.map.delete(key); }
  has(key) { return this.get(key) !== undefined; }
  close() { this.map.clear(); }
}

export class GroupMetadataCache {
  constructor({ ttlMs = 300000, now } = {}) { this.cache = new TtlCache({ ttlMs, now }); }
  async get(jid) { return this.cache.get(jid); }
  set(jid, meta) { if (jid && meta) this.cache.set(jid, meta); }
  invalidate(jid) { if (jid) this.cache.del(jid); }

  async fetch(sock, jid) {
    const hit = this.cache.get(jid);
    if (hit) return hit;
    const meta = await sock.groupMetadata(jid);
    this.set(jid, meta);
    return meta;
  }
}

export class MessageCache {
  constructor({ max = 1000 } = {}) { this.max = max; this.map = new Map(); this.meta = new Map(); }
  _key(key) { return key ? `${key.remoteJid || ""}:${key.id || ""}` : ""; }
  put(key, message) {
    if (!key?.id || !message) return;
    if (this.map.size >= this.max) { const first = this.map.keys().next().value; this.map.delete(first); this.meta.delete(first); }
    this.map.set(this._key(key), message);
    this.meta.set(this._key(key), { participant: key.participant || key.remoteJid || "", fromMe: !!key.fromMe });
  }
  async get(key) { return this.map.get(this._key(key)) || undefined; }
}

export function shouldIgnoreJid(jid) {

  return jid === "status@broadcast" || String(jid || "").endsWith("@newsletter")
    || String(jid || "").endsWith("@broadcast");
}

export function classifyDisconnect(status, consecutive440 = 0) {
  if ([401, 402, 403, 406].includes(status)) return { action: "stop", reason: "logout-or-ban" };
  if (status === 440)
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

    browser: Browsers.ubuntu(config?.raw?.whatsappAccount?.browserName || "Chrome"),

    markOnlineOnConnect: !!config?.optionsWa?.updatePresence,

    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid,
    generateHighQualityLinkPreview: false,
    cachedGroupMetadata: async (jid) => gc.get(jid),
    getMessage: async (key) => mc.get(key),

    msgRetryCounterCache: msgRetryCounterCache || new TtlCache({ ttlMs: 3600000, max: 2000 }),
    maxMsgRetryCount: 3,
    retryRequestDelayMs: 1000,
  };
}
