// WhatsApp version of GoatBot-Pro database options: sqlite | json | mongodb.
// A simple key-value document store: get(collection, id) / set / all / delete.
// - sqlite: Node's built-in node:sqlite (no separate package needed), data/bot.sqlite
// - json: atomic write JSON file, data/db-kv.json
// - mongodb: real MongoDB driver, connection string only from env MONGODB_URI

import fs from "node:fs";
import path from "node:path";

export class JsonBackend {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.file = path.join(dataDir, "db-kv.json");
    this.data = {};
    try {
      if (fs.existsSync(this.file)) this.data = JSON.parse(fs.readFileSync(this.file, "utf8")) || {};
    } catch {
      this.data = {};
    }
    this._timer = null;
  }
  async init() {}
  _save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    }, 200);
  }
  async get(coll, id) {
    return this.data[coll]?.[String(id)] ?? null;
  }
  async set(coll, id, value) {
    (this.data[coll] ??= {})[String(id)] = value;
    this._save();
  }
  async all(coll) {
    return { ...(this.data[coll] || {}) };
  }
  async delete(coll, id) {
    if (this.data[coll]) delete this.data[coll][String(id)];
    this._save();
  }
  async close() {}
}

export class SqliteBackend {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.file = path.join(dataDir, "bot.sqlite");
    this.db = null;
  }
  async init() {
    const { DatabaseSync } = await import("node:sqlite");
    this.db = new DatabaseSync(this.file);
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS kv (collection TEXT, id TEXT, value TEXT, PRIMARY KEY (collection, id))"
    );
  }
  async get(coll, id) {
    const row = this.db.prepare("SELECT value FROM kv WHERE collection=? AND id=?").get(coll, String(id));
    return row ? JSON.parse(row.value) : null;
  }
  async set(coll, id, value) {
    this.db
      .prepare("INSERT INTO kv(collection,id,value) VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET value=excluded.value")
      .run(coll, String(id), JSON.stringify(value));
  }
  async all(coll) {
    const out = {};
    for (const row of this.db.prepare("SELECT id,value FROM kv WHERE collection=?").all(coll)) {
      out[row.id] = JSON.parse(row.value);
    }
    return out;
  }
  async delete(coll, id) {
    this.db.prepare("DELETE FROM kv WHERE collection=? AND id=?").run(coll, String(id));
  }
  async close() {
    this.db?.close();
  }
}

export class MongoBackend {
  constructor(uri) {
    if (!uri) throw new Error("database.type=mongodb but env MONGODB_URI not given");
    this.uri = uri;
    this.coll = null;
    this.client = null;
  }
  async init() {
    const { MongoClient } = await import("mongodb");
    this.client = new MongoClient(this.uri);
    await this.client.connect();
    this.coll = this.client.db().collection("whatsapp_bot_kv");
    await this.coll.createIndex({ collection: 1, id: 1 }, { unique: true });
  }
  async get(coll, id) {
    const doc = await this.coll.findOne({ collection: coll, id: String(id) });
    return doc?.value ?? null;
  }
  async set(coll, id, value) {
    await this.coll.updateOne(
      { collection: coll, id: String(id) },
      { $set: { collection: coll, id: String(id), value } },
      { upsert: true }
    );
  }
  async all(coll) {
    const out = {};
    for await (const doc of this.coll.find({ collection: coll })) out[doc.id] = doc.value;
    return out;
  }
  async delete(coll, id) {
    await this.coll.deleteOne({ collection: coll, id: String(id) });
  }
  async close() {
    await this.client?.close();
  }
}

// Builds backend per config.database. On mongodb failure, sqlite fallback + warning
// (so the bot doesn't fully stop because of the database).
export async function createDatabase(config, logger) {
  const type = config.database?.type || "sqlite";
  let backend;
  try {
    if (type === "json") backend = new JsonBackend(config.dataDir);
    else if (type === "mongodb") backend = new MongoBackend(config.database.uriMongodb);
    else backend = new SqliteBackend(config.dataDir);
    await backend.init();
    logger?.info?.({ type }, "database ready");
    return backend;
  } catch (err) {
    if (type === "sqlite") throw err;
    logger?.warn?.({ err: String(err), type }, "database init fail, sqlite fallback");
    const fb = new SqliteBackend(config.dataDir);
    await fb.init();
    return fb;
  }
}
