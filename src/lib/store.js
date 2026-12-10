// JSON file database — economy balance/daily আর group setting (anti-link, welcome)।
// Write atomic (tmp file + rename), যাতে crash হলেও file নষ্ট না হয়।

import fs from "node:fs";
import path from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;

export class Store {
  constructor(dataDir, backend = null) {
    this.backend = backend;
    this.file = path.join(dataDir, "db.json");
    this.data = { users: {}, groups: {} };
    this._timer = null;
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
    const saved = await this.backend.get("store", "main").catch(() => null);
    if (saved?.users) this.data = { users: saved.users || {}, groups: saved.groups || {} };
  }

  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.saveNow(), 300);
  }

  saveNow() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.backend?.set("store", "main", this.data).catch(() => {});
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
