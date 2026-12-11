// Anti-suspend deep-fix regression: socket config defaults, caches,
// goat api anti-ban routing, quiet period/warmup ramp, disconnect verdict.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildSocketConfig, GroupMetadataCache, MessageCache, classifyDisconnect, shouldIgnoreJid } from "../func/socket-config.js";
import { AntiBan } from "../func/antiban.js";
import { makeApi } from "../bot/goatbot/api.js";

const Browsers = { ubuntu: (b) => ["Ubuntu", b, "22.04.4"] };
const cfg = (ab = {}) => ({
  enableTypingIndicator: false,
  humanizer: { enable: true, delayMs: 0, delayJitterMs: 0, cooldownMs: 0, maxPerMinute: 15 },
  antiBan: { enable: true, minSendGapMs: 0, duplicateWindowMs: 60000,
    broadcastGuard: { enable: true, maxSameTextChats: 3, windowMs: 300000 },
    firstContact: { onlyReply: true }, warmup: { enable: true, days: 7, maxPerMinute: 6, maxPerDay: 300 }, ...ab },
});

test("socket config: no full-history sync, offline, caches wired, status ignored", async () => {
  const gc = new GroupMetadataCache(); const mc = new MessageCache();
  const c = buildSocketConfig({ config: { optionsWa: {} }, auth: {}, logger: null, Browsers, groupCache: gc, messageCache: mc });
  assert.equal(c.syncFullHistory, false);
  assert.equal(c.shouldSyncHistoryMessage({ syncType: 1 }), false);
  assert.equal(c.markOnlineOnConnect, false);
  assert.equal(c.generateHighQualityLinkPreview, false);
  assert.deepEqual(c.browser, ["Ubuntu", "Chrome", "22.04.4"]);
  assert.equal(shouldIgnoreJid("status@broadcast"), true);
  assert.equal(shouldIgnoreJid("123@newsletter"), true);
  assert.equal(shouldIgnoreJid("123@g.us"), false);
  gc.set("g@g.us", { participants: [1] });
  assert.deepEqual(await c.cachedGroupMetadata("g@g.us"), { participants: [1] });
  assert.equal(await c.cachedGroupMetadata("x@g.us"), undefined);
  mc.put({ remoteJid: "g@g.us", id: "m1" }, { conversation: "hi" });
  assert.deepEqual(await c.getMessage({ remoteJid: "g@g.us", id: "m1" }), { conversation: "hi" });
  assert.equal(await c.getMessage({ remoteJid: "g@g.us", id: "nope" }), undefined); // never ""
  assert.ok(c.msgRetryCounterCache);
});

test("group cache: fetch once, invalidate refetches", async () => {
  let calls = 0;
  const sock = { groupMetadata: async () => ({ subject: "G", n: ++calls }) };
  const gc = new GroupMetadataCache();
  assert.equal((await gc.fetch(sock, "g@g.us")).n, 1);
  assert.equal((await gc.fetch(sock, "g@g.us")).n, 1);
  gc.invalidate("g@g.us");
  assert.equal((await gc.fetch(sock, "g@g.us")).n, 2);
});

test("quiet period blocks sends right after pairing; warmup cap ramps", async () => {
  const now = Date.now();
  const ab = new AntiBan(cfg(), { accountCreatedAt: now });
  ab.noteIncoming("1@s.whatsapp.net");
  assert.equal(ab.inQuietPeriod(), true);
  assert.equal(ab.checkSend({ chatJid: "1@s.whatsapp.net", text: "hi", isReply: true }).reason, "quiet-period");
  assert.equal(ab.warmupDailyCap(), 50);
  const abOld = new AntiBan(cfg(), { accountCreatedAt: now - 8 * 86400000 });
  assert.equal(abOld.inQuietPeriod(), false);
  assert.equal(abOld.warmupDailyCap(), 300);
  const abOff = new AntiBan(cfg({ newPairingQuietMinutes: 0 }), { accountCreatedAt: now });
  assert.equal(abOff.inQuietPeriod(), false);
});

test("goat api sendMessage goes through anti-ban guard (no bypass)", async () => {
  const sent = [];
  const sock = { sendMessage: async (jid, c) => { sent.push([jid, c.text]); return { key: { id: "s1", remoteJid: jid } }; },
    sendPresenceUpdate: async () => {} };
  const ab = new AntiBan(cfg({ newPairingQuietMinutes: 0 }), { accountCreatedAt: Date.now() - 86400000 });
  const api = makeApi({ sock: () => sock, keyStore: new Map(), nameOf: (x) => x, botNumber: () => "0", antiban: ab });
  // first-contact: অচেনা নম্বরে নিজে থেকে message blocked
  await assert.rejects(() => api.sendMessage("promo", "999"), /first-contact/);
  assert.equal(sent.length, 0);
  ab.noteIncoming("999@s.whatsapp.net");
  const info = await api.sendMessage("hello", "999");
  assert.equal(info.messageID, "s1");
  assert.deepEqual(sent, [["999@s.whatsapp.net", "hello"]]);
  // duplicate blocked
  await assert.rejects(() => api.sendMessage("hello", "999"), /duplicate/);
});

test("group op guard rate-limits add/remove", () => {
  const ab = new AntiBan(cfg({ newPairingQuietMinutes: 0, groupOpsPerHour: 2 }), { accountCreatedAt: Date.now() - 86400000 });
  assert.equal(ab.checkGroupOp().ok, true);
  assert.equal(ab.checkGroupOp().ok, true);
  assert.equal(ab.checkGroupOp().reason, "group-op-rate");
});

test("disconnect verdict: ban codes stop, repeated 440 stops", () => {
  for (const s of [401, 402, 403, 406]) assert.equal(classifyDisconnect(s).action, "stop");
  assert.equal(classifyDisconnect(440, 1).action, "reconnect");
  assert.equal(classifyDisconnect(440, 3).action, "stop");
  assert.equal(classifyDisconnect(515).action, "reconnect");
  assert.equal(classifyDisconnect(500).action, "reconnect");
});

test("config.json safe defaults: autoseen off, quiet 30min, warmup 7d", () => {
  const c = JSON.parse(fs.readFileSync(new URL("../config.json", import.meta.url), "utf8"));
  assert.equal(c.autoseen.enable, false);
  assert.equal(c.antiBan.newPairingQuietMinutes, 30);
  assert.equal(c.antiBan.warmup.days, 7);
  assert.equal(c.optionsWa.updatePresence, false);
});
