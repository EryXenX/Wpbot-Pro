// Native Store (economy/group) per-record backend persistence test।
// আসল WhatsApp login নাই — fake in-memory backend + আসল sqlite smoke।
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../database/store.js";
import { SqliteBackend } from "../database/database.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wa-store-"));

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

test("store: legacy blob migrate হয়ে per-record হয়, পরে per-record authoritative", async () => {
  const backend = fakeBackend({
    store: { main: {
      users: { "111@s.whatsapp.net": { balance: 700, lastDaily: 5 } },
      groups: { "9@g.us": { antilink: true, welcome: false } },
    } },
  });
  const store = new Store(tmp(), backend);
  await store.initFromBackend();
  assert.equal(store.balance("111@s.whatsapp.net"), 700);
  assert.equal(backend.data.store_users["111@s.whatsapp.net"].balance, 700);
  assert.equal(backend.data.store_groups["9@g.us"].antilink, true);

  backend.data.store.main.users["111@s.whatsapp.net"].balance = 9999;
  const store2 = new Store(tmp(), backend);
  await store2.initFromBackend();
  assert.equal(store2.balance("111@s.whatsapp.net"), 700);
});

test("store: শুধু বদলানো record লেখা হয়, delete backend-এও যায়, direct mutate ধরা পড়ে", async () => {
  const backend = fakeBackend();
  const store = new Store(tmp(), backend);
  await store.initFromBackend();
  store.addBalance("111@s.whatsapp.net", 100);
  store.addBalance("222@s.whatsapp.net", 50);
  store.setGroup("9@g.us", "antilink", true);
  await store.flush();
  assert.equal(backend.data.store_users["111@s.whatsapp.net"].balance, 100);
  assert.equal(backend.data.store_groups["9@g.us"].antilink, true);
  assert.equal(backend.data.store, undefined); // আর blob লেখা হয় না

  backend.ops.length = 0;
  store.data.users["111@s.whatsapp.net"].balance = 123; // সরাসরি mutate
  delete store.data.users["222@s.whatsapp.net"];
  await store.flush();
  assert.deepEqual(backend.ops.sort(), [
    ["delete", "store_users", "222@s.whatsapp.net"],
    ["set", "store_users", "111@s.whatsapp.net"],
  ]);
  assert.equal(backend.data.store_users["222@s.whatsapp.net"], undefined);
});

test("store: আসল sqlite backend-এ per-record row + reload", async () => {
  const dir = tmp();
  const backend = new SqliteBackend(dir);
  await backend.init();
  const store = new Store(dir, backend);
  await store.initFromBackend();
  store.claimDaily("111@s.whatsapp.net", 1_000_000, 250);
  store.setGroup("9@g.us", "welcome", false);
  await store.flush();
  assert.equal((await backend.get("store_users", "111@s.whatsapp.net")).balance, 250);
  assert.equal(await backend.get("store", "main"), null);
  await backend.close();

  const backend2 = new SqliteBackend(dir);
  await backend2.init();
  const store2 = new Store(tmp(), backend2); // খালি dir: শুধু backend থেকে আসবে
  await store2.initFromBackend();
  assert.equal(store2.balance("111@s.whatsapp.net"), 250);
  assert.equal(store2.group("9@g.us").welcome, false);
  await backend2.close();
});
