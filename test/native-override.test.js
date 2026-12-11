// Native override: FB-broken drop-in (pp/uid/tid/boxinfo/out)-এর
// WhatsApp equivalent native command goat dispatch-এর আগে চলবে।
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { handleMessage } from "../bot/handler.js";
import { loadCommands } from "../bot/commandLoader.js";
import { Store } from "../database/store.js";
import pp from "../bot/commands/pp.js";
import groupinfo from "../bot/commands/groupinfo.js";
import out from "../bot/commands/out.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
const msg = (text, participant = "8801222222222@s.whatsapp.net") => ({
  key: { remoteJid: "123@g.us", participant, fromMe: false, id: "x1" },
  message: { conversation: text },
});

test("native override command-গুলো load হয়, alias সহ", async () => {
  const commands = await loadCommands();
  for (const name of ["pp", "uid", "tid", "groupinfo", "boxinfo", "out", "leave"])
    assert.equal(commands.get(name)?.config?.nativeOverride, true, name);
});

test("handler: /uid native চলে (goat dispatch বাদ), record তৈরি হয়; /ping goat-এ যায়", async () => {
  const sent = [];
  const sock = {
    user: { id: "8801000000000:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => { sent.push({ jid, content }); return { key: { id: "m" + sent.length, remoteJid: jid } }; },
    groupMetadata: async () => ({ subject: "G", participants: [] }),
  };
  const created = [];
  let goatCalls = 0;
  const goat = {
    store: { data: { users: {}, threads: {} } },
    usersData: { create: async (id) => created.push(["user", id]) },
    threadsData: { create: async (id) => created.push(["thread", id]) },
    commands: new Map(),
    handleMessage: async () => { goatCalls++; return true; },
  };
  const base = { sock, commands: await loadCommands(), store: new Store(tmp()), startedAt: Date.now(), goat };
  await handleMessage({ ...base, msg: msg("/uid") });
  assert.equal(goatCalls, 0);
  assert.match(sent[0].content.text, /8801222222222@s\.whatsapp\.net/);
  assert.deepEqual(created, [["user", "8801222222222"], ["thread", "123@g.us"]]);
  sent.length = 0;
  await handleMessage({ ...base, msg: msg("/ping", "8801444444444@s.whatsapp.net") });
  assert.equal(goatCalls, 1);
});

test("pp: ছবি থাকলে image+caption+mention, privacy-তে text fallback", async () => {
  const replies = [];
  const reply = async (c) => replies.push(c);
  const m = msg("/pp");
  await pp.run({
    sock: { profilePictureUrl: async () => "https://example.invalid/pic.jpg" },
    msg: m, chatJid: "123@g.us", sender: "8801222222222@s.whatsapp.net", args: [], reply,
  });
  assert.equal(replies[0].image.url, "https://example.invalid/pic.jpg");
  assert.deepEqual(replies[0].mentions, ["8801222222222@s.whatsapp.net"]);
  replies.length = 0;
  await pp.run({
    sock: { profilePictureUrl: async () => { throw new Error("privacy"); } },
    msg: m, chatJid: "123@g.us", sender: "8801222222222@s.whatsapp.net", args: [], reply,
  });
  assert.match(replies[0].text, /privacy/);
  assert.equal(replies[0].image, undefined);
});

test("groupinfo: metadata থেকে নাম/member/admin, mention সহ", async () => {
  const replies = [];
  await groupinfo.run({
    sock: {
      groupMetadata: async () => ({
        subject: "Test Group", desc: "hello", creation: 1700000000,
        participants: [
          { id: "8801111111111@s.whatsapp.net", admin: "superadmin" },
          { id: "8801222222222@s.whatsapp.net" },
        ],
      }),
    },
    chatJid: "123@g.us",
    reply: async (c) => replies.push(c),
  });
  assert.match(replies[0].text, /Test Group[\s\S]*Members : 2[\s\S]*@8801111111111/);
  assert.deepEqual(replies[0].mentions, ["8801111111111@s.whatsapp.net"]);
});

test("out: confirm ছাড়া leave হয় না, confirm-এ আগে reply তারপর leave", async () => {
  const order = [];
  const sock = { groupLeave: async () => order.push("leave") };
  const reply = async () => order.push("reply");
  await out.run({ sock, chatJid: "123@g.us", args: [], reply });
  assert.deepEqual(order, ["reply"]);
  order.length = 0;
  await out.run({ sock, chatJid: "123@g.us", args: ["confirm"], reply });
  assert.deepEqual(order, ["reply", "leave"]);
});

import tagall from "../bot/commands/tagall.js";
import setavt from "../bot/commands/setavt.js";
import groupimage from "../bot/commands/groupimage.js";
import groupname from "../bot/commands/groupname.js";

const imgReplyMsg = () => ({
  key: { remoteJid: "123@g.us", participant: "8801222222222@s.whatsapp.net", id: "x2" },
  message: { extendedTextMessage: { text: "/setavt", contextInfo: {
    participant: "8801222222222@s.whatsapp.net", stanzaId: "q1",
    quotedMessage: { imageMessage: { caption: "pic" } },
  } } },
});

test("tagall/groupimage/groupname/setavt native override load হয়", async () => {
  const commands = await loadCommands();
  for (const name of ["tagall", "tag", "setavt", "changeavt", "groupimage", "groupname"])
    assert.equal(commands.get(name)?.config?.nativeOverride, true, name);
  assert.equal(commands.get("setavt").config.role, 2);
  assert.equal(commands.get("tagall").config.role, 1);
});

test("tagall: সবাই mention, 512 cap + note", async () => {
  const replies = [];
  const participants = Array.from({ length: 600 }, (_, i) => ({ id: `8801${String(i).padStart(7, "0")}@s.whatsapp.net` }));
  await tagall.run({
    sock: { groupMetadata: async () => ({ participants }) },
    chatJid: "123@g.us", args: ["meeting", "now"], reply: async (c) => replies.push(c),
  });
  assert.equal(replies[0].mentions.length, 512);
  assert.match(replies[0].text, /meeting now/);
  assert.match(replies[0].text, /Mentioned the first 512 of 600/);
});

test("setavt: quoted ছবি bot-এর নিজের JID-তে বসে; ছবি না থাকলে নির্দেশনা", async () => {
  const calls = []; const replies = [];
  await setavt.run({
    sock: { user: { id: "8801000000000:3@s.whatsapp.net" },
      updateProfilePicture: async (jid, buf) => calls.push([jid, buf.length]) },
    msg: imgReplyMsg(), reply: async (c) => replies.push(c),
    downloadMedia: async () => Buffer.from("jpg"),
  });
  assert.deepEqual(calls, [["8801000000000@s.whatsapp.net", 3]]);
  assert.match(replies[0], /✅/);
  replies.length = 0;
  await setavt.run({
    sock: { user: { id: "8801000000000@s.whatsapp.net" }, updateProfilePicture: async () => { throw new Error("x"); } },
    msg: msg("/setavt"), reply: async (c) => replies.push(c),
    downloadMedia: async () => Buffer.from("jpg"),
  });
  assert.match(replies[0], /Reply to an image/);
});

test("groupimage: group JID-তে বসে, bot admin না হলে fail message", async () => {
  const calls = []; const replies = [];
  await groupimage.run({
    sock: { updateProfilePicture: async (jid) => calls.push(jid) },
    msg: imgReplyMsg(), chatJid: "123@g.us", reply: async (c) => replies.push(c),
    downloadMedia: async () => Buffer.from("jpg"),
  });
  assert.deepEqual(calls, ["123@g.us"]);
  assert.match(replies[0], /✅/);
  replies.length = 0;
  await groupimage.run({
    sock: { updateProfilePicture: async () => { throw new Error("not admin"); } },
    msg: imgReplyMsg(), chatJid: "123@g.us", reply: async (c) => replies.push(c),
    downloadMedia: async () => Buffer.from("jpg"),
  });
  assert.match(replies[0], /bot is a group admin/);
});

test("groupname: নাম বসে, খালি/লম্বা নাম reject, API fail-এ message", async () => {
  const calls = []; const replies = [];
  const reply = async (c) => replies.push(c);
  await groupname.run({ sock: { groupUpdateSubject: async (j, n) => calls.push([j, n]) },
    chatJid: "123@g.us", args: ["আমাদের", "আড্ডা"], reply });
  assert.deepEqual(calls, [["123@g.us", "আমাদের আড্ডা"]]);
  await groupname.run({ sock: {}, chatJid: "123@g.us", args: [], reply });
  assert.match(replies[1], /Give a new name/);
  await groupname.run({ sock: {}, chatJid: "123@g.us", args: ["x".repeat(101)], reply });
  assert.match(replies[2], /at most 100/);
  await groupname.run({ sock: { groupUpdateSubject: async () => { throw new Error("no"); } },
    chatJid: "123@g.us", args: ["নাম"], reply });
  assert.match(replies[3], /bot is a group admin/);
});
