// Anti-suspend layer — unofficial WhatsApp bot-এর ban risk কমানোর জন্য।
// ⚠️ সৎ কথা: unofficial API-তে 100% ban-free guarantee কেউ দিতে পারে না।
// এখানে যা আছে: human-like delay + typing, rate limit (user/group/global),
// command cooldown, duplicate suppression, broadcast guard, নতুন account
// warmup, send queue (একটার পর একটা, মাঝে gap), first-contact guard।
// সব config.json-এর humanizer + antiBan থেকে tunable, default safe।

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class AntiBan {
  constructor(config, { now = () => Date.now(), random = Math.random, accountCreatedAt = null } = {}) {
    this.config = config;
    this.now = now;
    this.random = random;
    this.accountCreatedAt = accountCreatedAt; // warmup হিসাবের জন্য (session প্রথম তৈরি)
    this.hits = new Map(); // key -> [timestamps] rate limit window
    this.cooldowns = new Map(); // key -> last run ts
    this.recentTexts = []; // {text, chatJid, ts} duplicate/broadcast guard
    this.knownChats = new Set(); // যাদের message এসেছে / যেখানে reply গেছে
    this.sentToday = { day: "", count: 0 };
    this._queue = Promise.resolve();
    this._lastSendAt = 0;
  }

  get h() {
    return this.config.humanizer || {};
  }
  get ab() {
    return this.config.antiBan || {};
  }
  get enabled() {
    return this.ab.enable !== false;
  }

  // নতুন pairing-এর পরপরই send = সবচেয়ে বড় ban trigger। Session তৈরি
  // হওয়ার পর newPairingQuietMinutes পর্যন্ত কোনো send না (config-এ 0
  // করলে বন্ধ)। Owner test-ও এর মধ্যে পড়ে — ইচ্ছা করেই।
  inQuietPeriod() {
    const mins = this.ab.newPairingQuietMinutes ?? 30;
    if (!this.enabled || !mins || !this.accountCreatedAt) return false;
    return this.now() - this.accountCreatedAt < mins * 60000;
  }
  quietRemainingMs() {
    const mins = this.ab.newPairingQuietMinutes ?? 30;
    if (!this.accountCreatedAt) return 0;
    return Math.max(0, mins * 60000 - (this.now() - this.accountCreatedAt));
  }
  // Warmup daily cap ramp: প্রথম দিন অল্প, প্রতিদিন বাড়ে, maxPerDay cap।
  warmupDailyCap() {
    if (!this.accountCreatedAt) return this.ab.warmup?.maxPerDay || 300;
    const day = Math.floor((this.now() - this.accountCreatedAt) / 86400000);
    const ramp = [50, 100, 150, 200, 250, 300, 300];
    return Math.min(this.ab.warmup?.maxPerDay || 300, ramp[Math.min(day, ramp.length - 1)]);
  }
  // Group operation (add/remove/promote/demote) rate guard — একটানা
  // group op account_reachout_restricted/ban trigger।
  checkGroupOp() {
    if (!this.enabled) return { ok: true };
    if (this.inQuietPeriod()) return { ok: false, reason: "quiet-period" };
    const limit = this.ab.groupOpsPerHour ?? 10;
    if (!this._hit("group-ops", limit, 3600000)) return { ok: false, reason: "group-op-rate" };
    return { ok: true };
  }

  inWarmup() {
    const w = this.ab.warmup;
    if (!w?.enable || !this.accountCreatedAt) return false;
    return this.now() - this.accountCreatedAt < (w.days || 3) * 86400000;
  }

  // sliding window rate limit: limit-এর মধ্যে থাকলে true (hit record হয়)
  _hit(key, limit, windowMs = 60000) {
    if (!limit || limit <= 0) return true;
    const t = this.now();
    const arr = (this.hits.get(key) || []).filter((x) => t - x < windowMs);
    if (arr.length >= limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(t);
    this.hits.set(key, arr);
    return true;
  }

  // Command চালানোর আগে check। {ok} বা {ok:false, reason, waitMs}
  checkCommand({ sender, chatJid, commandName, isOwner = false }) {
    if (!this.enabled || isOwner) return { ok: true };
    // cooldown আগে peek (blocked attempt rate quota খাবে না)
    const cdMs0 = this.h.enable === false ? 0 : this.h.cooldownMs || 0;
    const cdKey = this.h.perCommand ? `${chatJid}:${commandName}` : chatJid;
    if (cdMs0 > 0) {
      const wait0 = cdMs0 - (this.now() - (this.cooldowns.get(cdKey) || 0));
      if (wait0 > 0) return { ok: false, reason: "cooldown", waitMs: wait0 };
    }
    const warm = this.inWarmup();
    const globalLimit = warm
      ? Math.min(this.h.maxPerMinute || 20, this.ab.warmup?.maxPerMinute || 8)
      : this.h.maxPerMinute || 20;
    if (!this._hit("global", globalLimit)) return { ok: false, reason: "global-rate" };
    if (!this._hit(`user:${sender}`, this.ab.perUserPerMinute || 6)) return { ok: false, reason: "user-rate" };
    if (chatJid?.endsWith("@g.us") && !this._hit(`group:${chatJid}`, this.ab.perGroupPerMinute || 15))
      return { ok: false, reason: "group-rate" };
    if (cdMs0 > 0) this.cooldowns.set(cdKey, this.now());
    return { ok: true };
  }

  // নির্দিষ্ট command-এর নিজের countDown (সেকেন্ড, GoatBot config.countDown)
  checkCountDown({ sender, commandName, countDownSec }) {
    if (!countDownSec) return { ok: true };
    const key = `cd:${sender}:${commandName}`;
    const last = this.cooldowns.get(key) || 0;
    const wait = countDownSec * 1000 - (this.now() - last);
    if (wait > 0) return { ok: false, reason: "countdown", waitMs: wait };
    this.cooldowns.set(key, this.now());
    return { ok: true };
  }

  noteIncoming(chatJid) {
    if (chatJid) this.knownChats.add(chatJid);
  }

  // পাঠানোর আগে guard: duplicate / broadcast / warmup daily / first-contact
  checkSend({ chatJid, text, isReply = false }) {
    if (!this.enabled) return { ok: true };
    if (this.inQuietPeriod()) return { ok: false, reason: "quiet-period", waitMs: this.quietRemainingMs() };
    const t = this.now();
    if (this.ab.firstContact?.onlyReply && !isReply && !this.knownChats.has(chatJid))
      return { ok: false, reason: "first-contact" };
    if (this.inWarmup()) {
      const day = new Date(t).toISOString().slice(0, 10);
      if (this.sentToday.day !== day) this.sentToday = { day, count: 0 };
      if (this.sentToday.count >= this.warmupDailyCap())
        return { ok: false, reason: "warmup-daily" };
    }
    if (text) {
      const dupWindow = this.ab.duplicateWindowMs || 60000;
      this.recentTexts = this.recentTexts.filter((r) => t - r.ts < Math.max(dupWindow, this.ab.broadcastGuard?.windowMs || 0));
      if (this.recentTexts.some((r) => r.chatJid === chatJid && r.text === text && t - r.ts < dupWindow))
        return { ok: false, reason: "duplicate" };
      const bg = this.ab.broadcastGuard;
      if (bg?.enable) {
        const chats = new Set(
          this.recentTexts.filter((r) => r.text === text && t - r.ts < (bg.windowMs || 300000)).map((r) => r.chatJid)
        );
        if (!chats.has(chatJid) && chats.size >= (bg.maxSameTextChats || 3))
          return { ok: false, reason: "broadcast" };
      }
    }
    return { ok: true };
  }

  noteSent({ chatJid, text }) {
    this.knownChats.add(chatJid);
    if (text) this.recentTexts.push({ chatJid, text, ts: this.now() });
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (this.sentToday.day !== day) this.sentToday = { day, count: 0 };
    this.sentToday.count++;
  }

  // Human-like delay: typing indicator + randomized wait, তারপর send।
  // sendFn = আসল sock.sendMessage call। Queue দিয়ে serialize হয় যাতে
  // একসাথে অনেক message burst না যায়; দুই send-এর মাঝে minSendGapMs gap।
  async send({ sock, chatJid, text, isReply = false, skipDelay = false }, sendFn) {
    const guard = this.checkSend({ chatJid, text, isReply });
    if (!guard.ok) return { sent: false, reason: guard.reason };
    const run = async () => {
      if (this.enabled && !skipDelay && this.h.enable !== false) {
        const base = this.h.delayMs || 0;
        const jitter = this.h.delayJitterMs || 0;
        const delay = base + Math.floor(this.random() * jitter);
        if (delay > 0) {
          if (this.config.enableTypingIndicator && sock?.sendPresenceUpdate) {
            await sock.sendPresenceUpdate("composing", chatJid).catch(() => {});
          }
          await sleep(delay);
          if (sock?.sendPresenceUpdate) await sock.sendPresenceUpdate("paused", chatJid).catch(() => {});
        }
      }
      const gap = (this.ab.minSendGapMs || 0) - (this.now() - this._lastSendAt);
      if (this.enabled && gap > 0) await sleep(gap);
      const result = await sendFn();
      this._lastSendAt = this.now();
      this.noteSent({ chatJid, text });
      return { sent: true, result };
    };
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }
}
