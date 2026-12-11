// GoatBot-Pro handler behavior: prefixOnly, suggestion, banned, onlyAdminBox,
// adminOnly, role, countDown, onAnyEvent — exact template সহ
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { handleMessage } from "../bot/handler.js";
import { loadCommands } from "../bot/commandLoader.js";
import { Store } from "../database/store.js";
import { GoatBotCompat } from "../bot/goatbot/index.js";
import { config } from "../config.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
function harness() {
  const sent = [];
  const sock = {
    user: { id: "8801000000000:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => { sent.push({ jid, content }); return { key: { id: "m" + sent.length, remoteJid: jid } }; },
    groupMetadata: async () => ({ subject: "G", participants: [{ id: "8801111111111@s.whatsapp.net", admin: "admin" }] }),
  };
  return { sent, sock };
}
const msg = (text, jid = "123@g.us", participant = "8801222222222@s.whatsapp.net") => ({
  key: { remoteJid: jid, participant, fromMe: false, id: "x1" },
  message: { conversation: text },
});

test("prefix-only: Hey I'm alive exact", async () => {
  const { sent, sock } = harness();
  await handleMessage({ sock, msg: msg("/"), commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now() });
  assert.equal(sent[0].content.text, "𝗛𝗲𝘆! I'm alive\n━━━━━━━━━━━━━━━━━\n› /help to see all commands");
});

test("command not found: suggestion সহ", async () => {
  const { sent, sock } = harness();
  await handleMessage({ sock, msg: msg("/pign"), commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now() });
  assert.match(sent[0].content.text, /Command Not Found[\s\S]*› \/ping/);
});

test("banned user: exact template, command চলে না", async () => {
  const { sent, sock } = harness();
  const goat = new GoatBotCompat({ sock, dataDir: tmp() });
  goat.store.data.users["8801222222222"] = { userID: "8801222222222", banned: { status: true, reason: "spam", date: "11/12/2026" }, data: {} };
  await handleMessage({ sock, msg: msg("/ping"), commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now(), goat });
  assert.match(sent[0].content.text, /Banned User[\s\S]*Reason : spam/);
  assert.ok(!sent.some((s) => String(s.content.text).includes("Pong")));
});

test("onlyAdminBox: non-admin block, admin pass", async () => {
  const { sent, sock } = harness();
  const goat = new GoatBotCompat({ sock, dataDir: tmp() });
  goat.store.data.threads["123@g.us"] = { threadID: "123@g.us", settings: {}, data: { onlyAdminBox: true }, banned: { status: false } };
  const commands = await loadCommands();
  await handleMessage({ sock, msg: msg("/ping"), commands, store: new Store(tmp()), startedAt: Date.now(), goat });
  assert.match(sent[0].content.text, /Only group admins can use this bot/);
  sent.length = 0;
  await handleMessage({ sock, msg: msg("/ping", "123@g.us", "8801111111111@s.whatsapp.net"), commands, store: new Store(tmp()), startedAt: Date.now(), goat });
  assert.ok(sent.some((s) => String(s.content.text).includes("Pong")));
});

test("role 1 command non-admin: onlyAdmin exact", async () => {
  const { sent, sock } = harness();
  await handleMessage({ sock, msg: msg("/kick"), commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now() });
  assert.match(sent[0].content.text, /Only group admins can use "kick"/);
});

test("countDown: দ্বিতীয়বার waitingForCommand", async () => {
  const { sent, sock } = harness();
  const commands = await loadCommands();
  const store = new Store(tmp());
  await handleMessage({ sock, msg: msg("/ping", "123@g.us", "8801333333333@s.whatsapp.net"), commands, store, startedAt: Date.now() });
  sent.length = 0;
  await handleMessage({ sock, msg: msg("/ping", "123@g.us", "8801333333333@s.whatsapp.net"), commands, store, startedAt: Date.now() });
  assert.match(sent[0].content.text, /Cooldown[\s\S]*Please wait/);
});

test("adminOnly mode: onlyAdminBot exact", async () => {
  const { sent, sock } = harness();
  config.adminOnly.enable = true;
  try {
    await handleMessage({ sock, msg: msg("/ping", "123@g.us", "8801444444444@s.whatsapp.net"), commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now() });
  } finally { config.adminOnly.enable = false; }
  assert.match(sent[0].content.text, /Only bot admins can use this/);
});

test("compat onAnyEvent + role object onChat skip", async () => {
  const { sent, sock } = harness();
  const goat = new GoatBotCompat({ sock, dataDir: tmp() });
  let any = 0, chat = 0;
  goat.commands.set("evt", { config: { name: "evt", role: { onStart: 0, onChat: 2 } },
    onAnyEvent: async () => { any++; }, onChat: async () => { chat++; }, onStart: async () => {} });
  await goat.handleMessage(msg("hello"));
  assert.equal(any, 1);
  assert.equal(chat, 0); // role 2 onChat, sender role 0
});

import { handleGroupParticipants } from "../bot/handler.js";
test("events: antileave নিজে leave করলে re-add, checkwarn 3 warn kick, logsbot DM", async () => {
  const sent = [], updates = [];
  const sock = {
    user: { id: "8801000000000:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => { sent.push({ jid, content }); return { key: { id: "m", remoteJid: jid } }; },
    groupMetadata: async () => ({ subject: "G", participants: [] }),
    groupParticipantsUpdate: async (g, p, a) => updates.push({ g, p, a }),
  };
  const store = new Store(tmp());
  // antileave
  await handleGroupParticipants({ sock, store, update: { id: "123@g.us", participants: ["8801222222222@s.whatsapp.net"], action: "remove", author: "8801222222222@s.whatsapp.net" } });
  assert.deepEqual(updates[0].a, "add");
  // checkwarn
  const goat = new GoatBotCompat({ sock, dataDir: tmp() });
  goat.store.data.threads["123@g.us"] = { threadID: "123@g.us", settings: {}, data: { warns: { "8801222222222": 3 } }, banned: { status: false } };
  await handleGroupParticipants({ sock, store, goat, update: { id: "123@g.us", participants: ["8801222222222@s.whatsapp.net"], action: "add", author: "8801111111111@s.whatsapp.net" } });
  assert.equal(updates[1].a, "remove");
  // logsbot + bot-added alive
  config.adminBot.push("8801999999999");
  try {
    await handleGroupParticipants({ sock, store, update: { id: "123@g.us", participants: ["8801000000000@s.whatsapp.net"], action: "add", author: "8801111111111@s.whatsapp.net" } });
  } finally { config.adminBot.pop(); }
  assert.ok(sent.some((s) => s.jid === "8801999999999@s.whatsapp.net" && /Bot added/.test(s.content.text)));
  assert.ok(sent.some((s) => /I'm alive/.test(s.content.text)));
});

import sharp from "sharp";
import { makeWelcomeCard, buildWelcomeSvg, fetchAvatarBuffer } from "../func/welcome-card.js";
test("welcome card: PNG 1200x630, XML escape, avatar composite, handler image+caption", async () => {
  const svg = buildWelcomeSvg({ userName: "<script>&\"x\"", groupName: "A<B> & C", memberCount: 7 });
  assert.ok(!svg.includes("<script>") && svg.includes("&lt;script&gt;") && svg.includes("Member #7"));
  const plain = await makeWelcomeCard({ userName: "@8801222222222", groupName: "Test <Group>", memberCount: 3 });
  assert.deepEqual([...plain.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]); // PNG magic
  const meta = await sharp(plain).metadata();
  assert.equal(meta.width, 1200); assert.equal(meta.height, 630);
  // আসল avatar buffer + নষ্ট buffer দুটোই card দেয় (নষ্টটা initials fallback)
  const avatar = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#ff0000" } }).png().toBuffer();
  assert.ok((await makeWelcomeCard({ userName: "Akash", groupName: "G", avatarBuffer: avatar })).length > 1000);
  assert.ok((await makeWelcomeCard({ userName: "Akash", groupName: "G", avatarBuffer: Buffer.from("junk") })).length > 1000);
  // avatar fetch: privacy/fail/size-cap সব null
  assert.equal(await fetchAvatarBuffer({}, "1@s.whatsapp.net"), null);
  assert.equal(await fetchAvatarBuffer({ profilePictureUrl: async () => { throw new Error("privacy"); } }, "1@s.whatsapp.net"), null);
  assert.equal(await fetchAvatarBuffer(
    { profilePictureUrl: async () => "https://x.test/a.jpg" }, "1@s.whatsapp.net",
    { maxBytes: 2, fetchFn: async () => new Response(Buffer.alloc(10)) }), null);
  // handler: welcomeCard on থাকলে join-এ image+caption+mention, off থাকলে text
  const sent = [];
  const sock = {
    user: { id: "8801000000000:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => { sent.push({ jid, content }); return { key: { id: "m", remoteJid: jid } }; },
    groupMetadata: async () => ({ subject: "Card Group", participants: [{ id: "8801222222222@s.whatsapp.net" }] }),
    profilePictureUrl: async () => { throw new Error("privacy"); },
  };
  const store = new Store(tmp());
  const prev = config.events.welcomeCard;
  config.events.welcomeCard = { enable: true };
  try {
    await handleGroupParticipants({ sock, store, update: { id: "456@g.us", participants: ["8801222222222@s.whatsapp.net"], action: "add", author: "8801111111111@s.whatsapp.net" } });
  } finally { config.events.welcomeCard = prev; }
  assert.equal(sent.length, 1);
  assert.ok(Buffer.isBuffer(sent[0].content.image) && sent[0].content.image.length > 1000);
  assert.match(sent[0].content.caption, /8801222222222/);
  assert.deepEqual(sent[0].content.mentions, ["8801222222222@s.whatsapp.net"]);
});
