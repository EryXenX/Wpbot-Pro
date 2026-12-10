// GoatBot-Pro-এর usersData / threadsData / globalData / dashBoardData-এর
// WhatsApp সংস্করণ। একই method signature, পেছনে JSON file (atomic write)।
// Record shape GoatBot-এর মতোই: user = { userID, name, exp, money?, data: {...} }
// thread = { threadID, threadName, adminIDs, members, settings, data }

import fs from "node:fs";
import path from "node:path";

function isObj(v) {
  return v && typeof v === "object" && !Array.isArray(v) && !Buffer.isBuffer(v);
}
function deepMerge(target, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  }
  return target;
}
function getPath(obj, p) {
  return String(p).split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, p, value) {
  const parts = String(p).split(".");
  let o = obj;
  for (const k of parts.slice(0, -1)) o = o[k] ??= {};
  o[parts.at(-1)] = value;
}

export class GoatDataStore {
  constructor(dataDir, backend = null) {
    this.backend = backend;
    this.file = path.join(dataDir, "goatbot-data.json");
    this.data = { users: {}, threads: {}, global: {}, dashboard: {} };
    this._timer = null;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
        for (const k of Object.keys(this.data)) this.data[k] = parsed?.[k] || {};
      }
    } catch {
      /* নষ্ট file হলে খালি দিয়ে শুরু */
    }
  }
  async initFromBackend() {
    if (!this.backend) return;
    const saved = await this.backend.get("goatbot", "main").catch(() => null);
    if (saved) for (const k of Object.keys(this.data)) this.data[k] = saved[k] || {};
  }
  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.saveNow(), 300);
  }
  saveNow() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.backend?.set("goatbot", "main", this.data).catch(() => {});
  }
}

// একটা collection-এর GoatBot-style accessor বানায়।
// makeDefault(id) নতুন record-এর shape দেয়।
function accessor(store, collection, makeDefault, extra = {}) {
  const coll = () => store.data[collection];
  const ensure = (id) => {
    id = String(id);
    if (!coll()[id]) coll()[id] = makeDefault(id);
    return coll()[id];
  };
  return {
    // get(id) -> পুরো record | get(id, "data.money") -> ওই path | get(id, path, default)
    async get(id, pathKey, defaultValue) {
      const rec = ensure(id);
      if (extra.onGet) await extra.onGet(rec, String(id)).catch(() => {});
      if (pathKey == null) return rec;
      const v = getPath(rec, pathKey);
      return v === undefined ? defaultValue : v;
    },
    // set(id, {money: 5}, "data") -> data.money = 5 (GoatBot-এর আসল ব্যবহার)
    // set(id, {data: {...}}) / set(id, value, "settings.sendWelcomeMessage")
    async set(id, data, pathKey) {
      const rec = ensure(id);
      if (pathKey != null) {
        if (isObj(data) && isObj(getPath(rec, pathKey))) deepMerge(getPath(rec, pathKey), data);
        else setPath(rec, pathKey, data);
      } else if (isObj(data)) deepMerge(rec, data);
      store.save();
      return rec;
    },
    async create(id, data = {}) {
      const rec = ensure(id);
      deepMerge(rec, data);
      store.save();
      return rec;
    },
    async getAll() {
      return Object.values(coll());
    },
    async delete(id) {
      delete coll()[String(id)];
      store.save();
    },
    async refreshInfo() {
      return true; // WhatsApp-এ metadata onGet-এই refresh হয়
    },
    ...extra.methods?.(ensure, store),
  };
}

export function makeDataLayers(store, hooks = {}) {
  const usersData = accessor(
    store,
    "users",
    (id) => ({ userID: id, name: hooks.nameOf?.(id) || id, exp: 0, money: 0, data: {} }),
    {
      onGet: async (rec, id) => {
        const name = hooks.nameOf?.(id);
        if (name && rec.name === id) rec.name = name;
      },
      methods: (ensure) => ({
        async getName(id) {
          return hooks.nameOf?.(String(id)) || ensure(id).name || String(id);
        },
        async getAvatarUrl(id) {
          if (!hooks.avatarUrl) throw new Error("getAvatarUrl: WhatsApp profile pic পাওয়া যায়নি");
          return hooks.avatarUrl(String(id));
        },
      }),
    }
  );

  const threadsData = accessor(
    store,
    "threads",
    (id) => ({
      threadID: id,
      threadName: "",
      adminIDs: [],
      participantIDs: [],
      members: [],
      isGroup: String(id).endsWith("@g.us"),
      settings: { sendWelcomeMessage: true, sendLeaveMessage: true, sendRankupMessage: true },
      data: {},
    }),
    {
      // group হলে live metadata দিয়ে threadName/adminIDs/participantIDs ভরে দেয়
      onGet: async (rec, id) => {
        if (hooks.threadInfo && id.endsWith("@g.us")) {
          const info = await hooks.threadInfo(id);
          if (info) {
            rec.threadName = info.threadName || rec.threadName;
            rec.adminIDs = info.adminIDs || rec.adminIDs;
            rec.participantIDs = info.participantIDs || rec.participantIDs;
            rec.members = (info.participantIDs || []).map((userID) => ({
              userID,
              name: hooks.nameOf?.(userID) || userID,
            }));
          }
        }
      },
    }
  );

  const globalData = accessor(store, "global", (id) => ({ key: id, data: {} }));
  const dashBoardData = accessor(store, "dashboard", (id) => ({ userID: id, data: {} }));

  return { usersData, threadsData, globalData, dashBoardData };
}
