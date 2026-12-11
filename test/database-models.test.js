// Per-model database controller + per-record backend persistence test।
// আসল WhatsApp login নাই — fake in-memory backend।
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoatDataStore, makeDataLayers } from "../bot/goatbot/data.js";
import { GoatBotCompat } from "../bot/goatbot/index.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wa-db-"));

function fakeBackend(seed = {}) {
  const data = JSON.parse(JSON.stringify(seed));
  const ops = [];
  return {
    data, ops,
    async get(coll, id) { return data[coll]?.[String(id)] ?? null; },
    async set(coll, id, value) {
      ops.push(["set", coll, String(id)]);
      (data[coll] ??= {})[String(id)] = JSON.parse(JSON.stringify(value));
    },
    async all(coll) { return { ...(data[coll] || {}) }; },
    async delete(coll, id) {
      ops.push(["delete", coll, String(id)]);
      if (data[coll]) delete data[coll][String(id)];
    },
  };
}

test("legacy blob migrate হয়ে per-record backend-এ যায়, পরে সেখান থেকেই load", async () => {
  const backend = fakeBackend({
    goatbot: { main: {
      users: { "111": { userID: "111", name: "A", exp: 5, money: 10, data: {} } },
      threads: { "9@g.us": { threadID: "9@g.us", threadName: "G", data: {} } },
      global: {}, dashboard: {},
    } },
  });
  const store = new GoatDataStore(tmp(), backend);
  await store.initFromBackend();
  assert.equal(store.data.users["111"].money, 10);
  assert.equal(backend.data.goatbot_users["111"].exp, 5);
  assert.equal(backend.data.goatbot_threads["9@g.us"].threadName, "G");

  // legacy blob বদলে গেলেও per-record-ই authoritative
  backend.data.goatbot.main.users["111"].money = 999;
  const store2 = new GoatDataStore(tmp(), backend);
  await store2.initFromBackend();
  assert.equal(store2.data.users["111"].money, 10);
});

test("শুধু বদলানো record লেখা হয়, delete backend-এও যায়", async () => {
  const backend = fakeBackend();
  const store = new GoatDataStore(tmp(), backend);
  await store.initFromBackend();
  const { usersData, threadsData } = makeDataLayers(store);
  await usersData.create("111", { money: 1 });
  await usersData.create("222", { money: 2 });
  await threadsData.create("9@g.us");
  await store.flush();
  assert.deepEqual(Object.keys(backend.data.goatbot_users).sort(), ["111", "222"]);

  backend.ops.length = 0;
  await usersData.set("111", { money: 50 });
  await threadsData.delete("9@g.us");
  await store.flush();
  assert.deepEqual(backend.ops.sort(), [
    ["delete", "goatbot_threads", "9@g.us"],
    ["set", "goatbot_users", "111"],
  ]);
  assert.equal(backend.data.goatbot_users["111"].money, 50);
  assert.equal(backend.data.goatbot_threads["9@g.us"], undefined);

  // সরাসরি mutate + save() ও diff-এ ধরা পড়ে
  backend.ops.length = 0;
  store.data.users["222"].money = 77;
  await store.saveNow();
  assert.deepEqual(backend.ops, [["set", "goatbot_users", "222"]]);
});

test("model: find/findAll/create/update/bulkWrite/delete + context-এ null না", async () => {
  const store = new GoatDataStore(tmp());
  const layers = makeDataLayers(store);
  await layers.userModel.create({ userID: "111", name: "A", money: 5, data: {} });
  await layers.userModel.create({ userID: "222", name: "B", money: 5, data: {} });
  assert.equal((await layers.userModel.findAll()).length, 2);
  assert.deepEqual((await layers.userModel.find({ money: 5 })).map((u) => u.userID), ["111", "222"]);
  assert.equal((await layers.userModel.update("111", { money: 9 })).money, 9);
  assert.equal((await layers.userModel.update({ name: "B" }, { $set: { exp: 3 } })).exp, 3);
  assert.equal(await layers.userModel.update("nope", { money: 1 }), null);
  await assert.rejects(() => layers.userModel.create({ name: "no-id" }), /userID/);

  const n = await layers.threadModel.bulkWrite([
    { insertOne: { document: { threadID: "1@g.us", threadName: "One", data: {} } } },
    { updateOne: { filter: { threadID: "2@g.us" }, update: { $set: { threadName: "Two" } }, upsert: true } },
    { threadID: "3@g.us", threadName: "Three", data: {} },
    { deleteOne: { filter: { threadID: "1@g.us" } } },
  ]);
  assert.equal(n, 4);
  assert.deepEqual((await layers.threadModel.findAll()).map((t) => t.threadID).sort(), ["2@g.us", "3@g.us"]);
  assert.equal(await layers.threadModel.delete("3@g.us"), true);
  assert.equal(await layers.threadModel.delete("3@g.us"), false);

  const goat = new GoatBotCompat({ dataDir: tmp(), logger: { warn() {}, log() {} } });
  const ctx = goat._context({ config: { name: "x" } }, null, []);
  for (const k of ["threadModel", "userModel", "globalModel", "dashBoardModel"])
    assert.equal(typeof ctx[k]?.findAll, "function", `${k} context-এ নাই`);
  assert.equal(typeof global.db.userModel?.bulkWrite, "function");
});
