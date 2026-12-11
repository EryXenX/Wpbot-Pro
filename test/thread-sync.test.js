// database.autoSyncWhenStart / autoRefreshThreadInfoFirstTime equivalent test।
// Fake sock/goat — আসল WhatsApp login নয়।
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncThreadsOnStart } from "../func/thread-sync.js";
import { GoatDataStore, makeDataLayers } from "../bot/goatbot/data.js";

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wpbot-sync-"));
  const store = new GoatDataStore(dir);
  const layers = makeDataLayers(store);
  const goat = { store, ...layers };
  const sock = {
    groupFetchAllParticipating: async () => ({
      "111@g.us": {
        subject: "Group One",
        participants: [
          { id: "8801@s.whatsapp.net", admin: "superadmin" },
          { id: "8802:3@s.whatsapp.net", admin: null },
        ],
      },
      "222@g.us": { subject: "Group Two", participants: [{ id: "8802@s.whatsapp.net", admin: "admin" }] },
      "8809@s.whatsapp.net": { subject: "not a group", participants: [] },
    }),
  };
  return { goat, sock, store };
}
const cfg = (autoSyncWhenStart, autoRefreshThreadInfoFirstTime) => ({
  database: { autoSyncWhenStart, autoRefreshThreadInfoFirstTime },
});

test("autoSyncWhenStart off: fetch-ই হয় না", async () => {
  const { goat } = fixture();
  let called = false;
  const sock = { groupFetchAllParticipating: async () => { called = true; return {}; } };
  const r = await syncThreadsOnStart({ sock, goat, config: cfg(false, true) });
  assert.equal(r.reason, "disabled");
  assert.equal(called, false);
});

test("autoSync on: নতুন thread+user তৈরি, admin/participant ঠিক", async () => {
  const { goat, sock, store } = fixture();
  const r = await syncThreadsOnStart({ sock, goat, config: cfg(true, true) });
  assert.deepEqual([r.created, r.refreshed, r.skipped, r.usersCreated], [2, 0, 0, 2]);
  const t = store.data.threads["111@g.us"];
  assert.equal(t.threadName, "Group One");
  assert.deepEqual(t.adminIDs, ["8801"]);
  assert.deepEqual(t.participantIDs, ["8801", "8802"]); // device suffix বাদ
  assert.equal(t.isGroup, true);
  assert.ok(store.data.users["8801"] && store.data.users["8802"]);
  assert.equal(store.data.threads["8809@s.whatsapp.net"], undefined);
});

test("firstTimeOnly: existing record ছোঁয় না; off হলে refresh, data অক্ষত", async () => {
  const { goat, sock, store } = fixture();
  await syncThreadsOnStart({ sock, goat, config: cfg(true, true) });
  store.data.threads["111@g.us"].threadName = "Old Name";
  store.data.threads["111@g.us"].data.prefix = "!";
  store.data.users["8801"].exp = 99;

  const r1 = await syncThreadsOnStart({ sock, goat, config: cfg(true, true) });
  assert.deepEqual([r1.created, r1.refreshed, r1.skipped], [0, 0, 2]);
  assert.equal(store.data.threads["111@g.us"].threadName, "Old Name");

  const r2 = await syncThreadsOnStart({ sock, goat, config: cfg(true, false) });
  assert.deepEqual([r2.created, r2.refreshed, r2.skipped, r2.usersCreated], [0, 2, 0, 0]);
  assert.equal(store.data.threads["111@g.us"].threadName, "Group One");
  assert.equal(store.data.threads["111@g.us"].data.prefix, "!"); // per-thread setting বেঁচে আছে
  assert.equal(store.data.users["8801"].exp, 99); // user data overwrite হয়নি
});

test("fetch fail: throw না করে reason দেয়", async () => {
  const { goat } = fixture();
  const sock = { groupFetchAllParticipating: async () => { throw new Error("boom"); } };
  const r = await syncThreadsOnStart({ sock, goat, config: cfg(true, true) });
  assert.equal(r.reason, "fetch-failed");
});
