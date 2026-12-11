// GoatBot-Pro system port-এর test: config, language, database, anti-ban, selfListen।
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../config.js";
import { parseLang, getLang } from "../func/lang.js";
import { JsonBackend, SqliteBackend, createDatabase } from "../database/database.js";
import { AntiBan } from "../func/antiban.js";
import { handleMessage } from "../bot/handler.js";
import { Store } from "../database/store.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));

test("config.json load: prefix, humanizer, antiBan, database, selfListen", () => {
  assert.equal(config.prefix, "/");
  assert.equal(config.humanizer.enable, true);
  assert.equal(config.antiBan.enable, true);
  assert.ok(["sqlite", "json", "mongodb"].includes(config.database.type));
  assert.equal(config.selfListen, true);
  assert.equal(config.database.uriMongodb, process.env.MONGODB_URI || ""); // env ছাড়া খালি
  assert.ok(config.configCommands.envCommands.daily);
});

test("language: .lang parse + getLang %1 placeholder", () => {
  const parsed = parseLang("# comment\nkey=Hello %1\nempty=\nbad line");
  assert.equal(parsed.key, "Hello %1");
  assert.match(getLang("handler.cooldown", 5), /5/);
  assert.equal(getLang("no.such.key"), "no.such.key");
});

test("database json backend roundtrip", async () => {
  const db = new JsonBackend(tmp());
  await db.init();
  await db.set("users", "123", { money: 50 });
  assert.deepEqual(await db.get("users", "123"), { money: 50 });
  assert.deepEqual(Object.keys(await db.all("users")), ["123"]);
  await db.delete("users", "123");
  assert.equal(await db.get("users", "123"), null);
});

test("database sqlite backend roundtrip + persist", async () => {
  const dir = tmp();
  const db = new SqliteBackend(dir);
  await db.init();
  await db.set("threads", "g1", { settings: { welcome: true } });
  await db.close();
  const db2 = new SqliteBackend(dir);
  await db2.init();
  assert.deepEqual(await db2.get("threads", "g1"), { settings: { welcome: true } });
  await db2.close();
});

test("createDatabase mongodb without URI falls back to sqlite", async () => {
  const db = await createDatabase(
    { dataDir: tmp(), database: { type: "mongodb", uriMongodb: "" } },
    { warn() {}, info() {} }
  );
  await db.set("x", "1", { ok: true });
  assert.deepEqual(await db.get("x", "1"), { ok: true });
  await db.close();
});

function fakeConfig(over = {}) {
  return {
    enableTypingIndicator: true,
    humanizer: { enable: true, delayMs: 0, delayJitterMs: 0, cooldownMs: 5500, perCommand: true, maxPerMinute: 20 },
    antiBan: {
      enable: true, newPairingQuietMinutes: 0, perUserPerMinute: 2, perGroupPerMinute: 15, minSendGapMs: 0,
      duplicateWindowMs: 60000,
      broadcastGuard: { enable: true, maxSameTextChats: 2, windowMs: 300000 },
      warmup: { enable: true, days: 3, maxPerMinute: 8, maxPerDay: 2 },
      firstContact: { onlyReply: true },
    },
    ...over,
  };
}

test("anti-ban: per-user rate limit + command cooldown", () => {
  let t = 1000000;
  const ab = new AntiBan(fakeConfig(), { now: () => t });
  const base = { sender: "111@s.whatsapp.net", chatJid: "g@g.us" };
  assert.equal(ab.checkCommand({ ...base, commandName: "ping" }).ok, true);
  const cd = ab.checkCommand({ ...base, commandName: "ping" });
  assert.equal(cd.ok, false);
  assert.equal(cd.reason, "cooldown");
  assert.equal(ab.checkCommand({ ...base, commandName: "menu" }).ok, true); // perCommand
  assert.equal(ab.checkCommand({ ...base, commandName: "help" }).ok, false); // user rate 2/min
  t += 61000;
  assert.equal(ab.checkCommand({ ...base, commandName: "ping" }).ok, true);
});

test("anti-ban: duplicate + broadcast + first-contact guard", () => {
  const ab = new AntiBan(fakeConfig(), { now: () => 5000000 });
  assert.equal(ab.checkSend({ chatJid: "999@s.whatsapp.net", text: "hi" }).reason, "first-contact");
  ab.noteIncoming("999@s.whatsapp.net");
  assert.equal(ab.checkSend({ chatJid: "999@s.whatsapp.net", text: "hi", isReply: true }).ok, true);
  ab.noteSent({ chatJid: "999@s.whatsapp.net", text: "hi" });
  assert.equal(ab.checkSend({ chatJid: "999@s.whatsapp.net", text: "hi", isReply: true }).reason, "duplicate");
  ab.noteIncoming("888@s.whatsapp.net");
  ab.noteSent({ chatJid: "888@s.whatsapp.net", text: "promo" });
  ab.noteIncoming("777@s.whatsapp.net");
  ab.noteSent({ chatJid: "777@s.whatsapp.net", text: "promo" });
  ab.noteIncoming("666@s.whatsapp.net");
  assert.equal(ab.checkSend({ chatJid: "666@s.whatsapp.net", text: "promo", isReply: true }).reason, "broadcast");
});

test("anti-ban: warmup daily cap + send queue typing delay", async () => {
  const ab = new AntiBan(fakeConfig(), { now: () => Date.now(), accountCreatedAt: Date.now() });
  assert.equal(ab.inWarmup(), true);
  ab.noteIncoming("1@s.whatsapp.net");
  let typing = 0;
  const sock = { sendPresenceUpdate: async (s) => { if (s === "composing") typing++; } };
  const cfg = fakeConfig();
  cfg.humanizer.delayMs = 5;
  const ab2 = new AntiBan(cfg, { accountCreatedAt: Date.now() });
  ab2.noteIncoming("1@s.whatsapp.net");
  const r = await ab2.send({ sock, chatJid: "1@s.whatsapp.net", text: "hello", isReply: true }, async () => "sent");
  assert.equal(r.sent, true);
  assert.equal(typing, 1);
});

test("selfListen on: own group command runs; off: ignored", async () => {
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => sent.push(payload.text), sendPresenceUpdate: async () => {} };
  const commands = new Map([["ping", { config: { name: "ping", role: 0 }, run: async ({ reply }) => reply("pong") }]]);
  const store = new Store(tmp());
  const msg = {
    key: { remoteJid: "123@g.us", participant: "8801000000000@s.whatsapp.net", fromMe: true, id: "1" },
    message: { conversation: "/ping" },
  };
  const old = config.selfListen;
  config.selfListen = true;
  await handleMessage({ sock, msg, commands, store, startedAt: Date.now(), logger: null, goat: null, antiban: null });
  assert.deepEqual(sent, ["pong"]);
  config.selfListen = false;
  await handleMessage({ sock, msg, commands, store, startedAt: Date.now(), logger: null, goat: null, antiban: null });
  assert.deepEqual(sent, ["pong"]); // নতুন কিছু যায়নি
  config.selfListen = old;
});
