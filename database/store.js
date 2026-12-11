// JSON file database — economy balance/daily আর group setting (anti-link, welcome)।
// Write atomic (tmp file + rename), যাতে crash হলেও file নষ্ট না হয়।
// Backend (sqlite/mongodb/json-kv) থাকলে per-record persistence:
// প্রতিটা user/group আলাদা row (store_users/<jid>, store_groups/<jid>),
// শুধু বদলানো record লেখা হয়, delete backend-এও যায়।
// পুরনো এক-blob ("store"/"main") থাকলে প্রথম load-এ migrate হয়,
// তারপর per-record-ই authoritative (GoatDataStore-এর একই নিয়ম)।

import fs from "node:fs";
import path from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;
const COLLECTIONS = ["users", "groups"];
const backendColl = (coll) => `store_${coll}`;
const cloneJson = (v) => JSON.parse(JSON.stringify(v));

export class Store {
  constructor(dataDir, backend = null) {
    this.backend = backend;
    this.file = path.join(dataDir, "db.json");
    this.data = { users: {}, groups: {} };
    this._timer = null;
    this._persisted = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
    this._syncing = null;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
        if (parsed && typeof parsed === "object") {
          this.data.users = parsed.users || {};
          this.data.groups = parsed.groups || {};
        }
      }
    } catch {
      // নষ্ট file হলে খালি database দিয়ে শুরু — bot বন্ধ হবে না
      this.data = { users: {}, groups: {} };
    }
  }

  // database backend (sqlite/mongodb) থাকলে সেখান থেকে load
  async initFromBackend() {
    if (!this.backend) return;
    const legacy = await this.backend.get("store", "main").catch(() => null);
    let migrated = false;
    for (const coll of COLLECTIONS) {
      const records = await this.backend.all(backendColl(coll)).catch(() => null);
      if (records && Object.keys(records).length) {
        this.data[coll] = records;
        this._persisted[coll] = new Map(
          Object.entries(records).map(([id, rec]) => [String(id), JSON.stringify(rec)])
        );
      } else if (legacy?.[coll] && Object.keys(legacy[coll]).length) {
        this.data[coll] = legacy[coll];
        migrated = true; // _persisted খালি -> sync-এ per-record লেখা হবে
      }
    }
    if (migrated) await this._syncBackend().catch(() => {});
  }

  async _syncBackend() {
    if (!this.backend) return;
    if (this._syncing) return this._syncing;
    const run = (async () => {
      for (let pass = 0; pass < 5; pass++) {
        let changed = false;
        for (const coll of COLLECTIONS) {
          const current = this.data[coll] || {};
          for (const [id, rec] of Object.entries(current)) {
            const json = JSON.stringify(rec);
            if (this._persisted[coll].get(String(id)) === json) continue;
            changed = true;
            await this.backend.set(backendColl(coll), String(id), cloneJson(rec));
            this._persisted[coll].set(String(id), json);
          }
          for (const id of [...this._persisted[coll].keys()]) {
            if (Object.hasOwn(current, id)) continue;
            changed = true;
            await this.backend.delete(backendColl(coll), id);
            this._persisted[coll].delete(id);
          }
        }
        if (!changed) break;
      }
    })();
    this._syncing = run.finally(() => { this._syncing = null; });
    return this._syncing;
  }

  async flush() {
    clearTimeout(this._timer);
    await this._syncBackend();
  }

  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.saveNow(), 300);
  }

  saveNow() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    return this._syncBackend().catch(() => {});
  }

  user(jid) {
    if (!this.data.users[jid]) {
      this.data.users[jid] = { balance: 0, lastDaily: 0 };
    }
    return this.data.users[jid];
  }

  balance(jid) {
    return this.user(jid).balance;
  }

  addBalance(jid, amount) {
    const u = this.user(jid);
    u.balance += amount;
    this.save();
    return u.balance;
  }

  // Daily reward: 24 ঘণ্টায় একবার। now inject করা যায় test-এর জন্য।
  claimDaily(jid, now = Date.now(), reward = null) {
    const u = this.user(jid);
    const wait = u.lastDaily ? u.lastDaily + DAY_MS - now : 0;
    if (wait > 0) return { ok: false, waitMs: wait, balance: u.balance };
    const amount = reward ?? (100 + Math.floor(Math.random() * 401)); // 100–500
    u.balance += amount;
    u.lastDaily = now;
    this.save();
    return { ok: true, amount, balance: u.balance };
  }

  group(jid) {
    if (!this.data.groups[jid]) {
      this.data.groups[jid] = { antilink: false, welcome: true };
    }
    return this.data.groups[jid];
  }

  setGroup(jid, key, value) {
    this.group(jid)[key] = value;
    this.save();
    return this.group(jid);
  }
}

export { DAY_MS };
