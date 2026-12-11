// WhatsApp version of GoatBot-Pro's usersData / threadsData / globalData / dashBoardData.
// Same method signatures. Behind it, per-model persistence:
// each record is a separate row/document in the backend (goatbot_users/<id> etc.),
// only changed records are written; JSON file stays as local backup.
// If old single-blob ("goatbot"/"main") data exists, it migrates on first load.
// Record shape like GoatBot's: user = { userID, name, exp, money?, data: {...} }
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

export const GOAT_COLLECTIONS = ["users", "threads", "global", "dashboard"];
const backendColl = (coll) => `goatbot_${coll}`;
const cloneJson = (v) => JSON.parse(JSON.stringify(v));

export class GoatDataStore {
  constructor(dataDir, backend = null) {
    this.backend = backend;
    this.file = path.join(dataDir, "goatbot-data.json");
    this.data = { users: {}, threads: {}, global: {}, dashboard: {} };
    this._timer = null;
    // last successfully written backend state (coll -> id -> JSON), for diffing
    this._persisted = Object.fromEntries(GOAT_COLLECTIONS.map((c) => [c, new Map()]));
    this._syncing = null;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
        for (const k of GOAT_COLLECTIONS) this.data[k] = parsed?.[k] || {};
      }
    } catch {
    }
  }
  async initFromBackend() {
    if (!this.backend) return;
    const legacy = await this.backend.get("goatbot", "main").catch(() => null);
    let migrated = false;
    for (const coll of GOAT_COLLECTIONS) {
      const records = await this.backend.all(backendColl(coll)).catch(() => null);
      if (records && Object.keys(records).length) {
        // per-record data is authoritative
        this.data[coll] = records;
        this._persisted[coll] = new Map(
          Object.entries(records).map(([id, rec]) => [String(id), JSON.stringify(rec)])
        );
      } else if (legacy?.[coll] && Object.keys(legacy[coll]).length) {
        this.data[coll] = legacy[coll];
        migrated = true; // _persisted empty -> per-record write on next sync
      }
    }
    if (migrated) await this._syncBackend().catch(() => {});
  }
  // Writes only changed/new records, deletes removed records from backend too.
  // Even direct object mutation + save() is caught by the diff.
  async _syncBackend() {
    if (!this.backend) return;
    if (this._syncing) return this._syncing;
    const run = (async () => {
      // if mutation happens during sync, another pass (max 5, to avoid loops)
      for (let pass = 0; pass < 5; pass++) {
        let changed = false;
        for (const coll of GOAT_COLLECTIONS) {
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
  // Wait until pending backend writes finish (for test/shutdown)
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
}

// Builds a GoatBot-style accessor for one collection.
// makeDefault(id) gives the shape of a new record.
function accessor(store, collection, makeDefault, extra = {}) {
  const coll = () => store.data[collection];
  const ensure = (id) => {
    id = String(id);
    if (!coll()[id]) coll()[id] = makeDefault(id);
    return coll()[id];
  };
  return {
    // get(id) -> whole record | get(id, "data.money") -> that path | get(id, path, default)
    async get(id, pathKey, defaultValue) {
      const rec = ensure(id);
      if (extra.onGet) await extra.onGet(rec, String(id)).catch(() => {});
      if (pathKey == null) return rec;
      const v = getPath(rec, pathKey);
      return v === undefined ? defaultValue : v;
    },
    // set(id, {money: 5}, "data") -> data.money = 5 (GoatBot's actual usage)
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
      return true; // on WhatsApp, metadata refreshes on onGet itself
    },
    ...extra.methods?.(ensure, store),
  };
}

// Per-model controller (threadModel/userModel/globalModel/dashBoardModel):
// Previously null was passed in command context. Self-written equivalent — find/findAll
// (matching filter object), create, update (id or filter), bulkWrite
// (insertOne/updateOne/deleteOne or plain record array = upsert), delete.
const MODEL_ID_KEYS = { users: "userID", threads: "threadID", global: "key", dashboard: "userID" };

function matchesFilter(rec, filter) {
  return Object.entries(filter || {}).every(([k, v]) =>
    JSON.stringify(getPath(rec, k)) === JSON.stringify(v));
}

export function makeModel(store, collection) {
  const idKey = MODEL_ID_KEYS[collection];
  const coll = () => store.data[collection];
  const idOf = (data) => data?.[idKey] ?? data?.email ?? data?.id;
  const findRec = (idOrFilter) => {
    if (idOrFilter == null) return null;
    if (typeof idOrFilter !== "object") return coll()[String(idOrFilter)] || null;
    return Object.values(coll()).find((rec) => matchesFilter(rec, idOrFilter)) || null;
  };
  const upsert = (data) => {
    const id = idOf(data);
    if (id == null || id === "") throw new Error(`${collection} model: no ${idKey} in record`);
    const rec = coll()[String(id)] || (coll()[String(id)] = {});
    deepMerge(rec, cloneJson(data));
    if (rec[idKey] == null) rec[idKey] = String(id);
    return rec;
  };
  return {
    async find(filter) {
      const all = Object.values(coll());
      return filter ? all.filter((rec) => matchesFilter(rec, filter)) : all;
    },
    async findAll() { return Object.values(coll()); },
    async findOne(idOrFilter) { return findRec(idOrFilter); },
    async create(data) {
      const rec = upsert(data);
      store.save();
      return rec;
    },
    async update(idOrFilter, data) {
      const rec = findRec(idOrFilter);
      if (!rec) return null;
      deepMerge(rec, cloneJson(data?.$set || data || {}));
      store.save();
      return rec;
    },
    async delete(idOrFilter) {
      const rec = findRec(idOrFilter);
      if (!rec) return false;
      delete coll()[String(idOf(rec))];
      store.save();
      return true;
    },
    async bulkWrite(ops) {
      let count = 0;
      for (const op of ops || []) {
        if (op?.insertOne?.document) { upsert(op.insertOne.document); count++; }
        else if (op?.updateOne) {
          const { filter, update, upsert: doUpsert } = op.updateOne;
          const rec = findRec(filter);
          if (rec) { deepMerge(rec, cloneJson(update?.$set || update || {})); count++; }
          else if (doUpsert) { upsert({ ...(filter || {}), ...(update?.$set || update || {}) }); count++; }
        } else if (op?.deleteOne) {
          const rec = findRec(op.deleteOne.filter);
          if (rec) { delete coll()[String(idOf(rec))]; count++; }
        } else if (op && typeof op === "object") { upsert(op); count++; }
      }
      store.save();
      return count;
    },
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
          if (!hooks.avatarUrl) throw new Error("getAvatarUrl: WhatsApp profile pic not found");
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
      // for groups, fills threadName/adminIDs/participantIDs from live metadata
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

  return {
    usersData, threadsData, globalData, dashBoardData,
    userModel: makeModel(store, "users"),
    threadModel: makeModel(store, "threads"),
    globalModel: makeModel(store, "global"),
    dashBoardModel: makeModel(store, "dashboard"),
  };
}
