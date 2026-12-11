import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoatBotCompat } from "../bot/goatbot/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const BOT = "8801000000000";
const ADMIN = "8801111111111";
const USER = "8801222222222";
const GROUP = "120363000000000000@g.us";

function fakeSock(sent) {
  let n = 0;
  return {
    user: { id: `${BOT}:1@s.whatsapp.net` },
    async sendMessage(jid, content, opts) {
      sent.push({ jid, content, opts });
      return { key: { id: `BOTMSG${++n}`, remoteJid: jid, fromMe: true } };
    },
    async groupMetadata() {
      return {
        subject: "Test Group",
        participants: [
          { id: `${BOT}@s.whatsapp.net`, admin: "admin" },
          { id: `${ADMIN}@s.whatsapp.net`, admin: "admin" },
          { id: `${USER}@s.whatsapp.net`, admin: null },
        ],
      };
    },
    async groupParticipantsUpdate(jid, participants, action) {
      sent.push({ groupUpdate: { jid, participants, action } });
      return [{ status: "200" }];
    },
    async profilePictureUrl() { throw new Error("no pic"); },
  };
}

function msg(text, { from = USER, group = true, quoted = null, mentioned = [] } = {}) {
  const contextInfo = {};
  if (mentioned.length) contextInfo.mentionedJid = mentioned;
  if (quoted) {
    contextInfo.stanzaId = quoted.id;
    contextInfo.participant = quoted.participant;
    contextInfo.quotedMessage = { conversation: quoted.text || "" };
  }
  return {
    key: {
      remoteJid: group ? GROUP : `${from}@s.whatsapp.net`,
      participant: group ? `${from}@s.whatsapp.net` : undefined,
      id: `MSG${Math.random().toString(36).slice(2, 8)}`,
      fromMe: false,
    },
    pushName: "Test User",
    messageTimestamp: Math.floor(Date.now() / 1000),
    message: Object.keys(contextInfo).length
      ? { extendedTextMessage: { text, contextInfo } }
      : { conversation: text },
  };
}

async function setup() {
  const sent = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-goat-"));
  const goat = new GoatBotCompat({
    sock: fakeSock(sent),
    dataDir: dir,
    cmdsDir: path.join(here, "fixtures/goatbot/cmds"),
    eventsDir: path.join(here, "fixtures/goatbot/events"),
    logger: { log() {}, warn() {}, error() {} },
  });
  const report = await goat.load();
  return { goat, sent, report, dir };
}
const texts = (sent) => sent.map((s) => s.content?.text).filter(Boolean);

test("GoatBot CJS commands/events load, no load errors", async () => {
  const { report } = await setup();
  assert.deepEqual(report.errors, []);
  for (const name of ["balance", "daily", "kick", "quiz", "hello", "react", "fbonly"]) {
    assert.ok(report.commands.includes(name), `${name} did not load`);
  }
  assert.ok(report.events.includes("welcome"));
});

test("balance: usersData.get + getName + api.sendMessage(threadID, messageID)", async () => {
  const { goat, sent } = await setup();
  await goat.usersData.set(USER, { money: 750 }, "data");
  assert.equal(await goat.handleMessage(msg("/balance")), true);
  assert.ok(texts(sent).some((t) => t.includes("$750")), texts(sent).join(" | "));

  await goat.handleMessage(msg("/bal @x", { mentioned: [`${ADMIN}@s.whatsapp.net`] }));
  assert.ok(texts(sent).some((t) => t.includes("Balance of")));
});

test("daily: usersData.set merges whole data, second time gives cooldown message", async () => {
  const { goat, sent } = await setup();
  await goat.handleMessage(msg("/daily"));
  assert.ok(texts(sent).some((t) => t.includes("claimed, balance 500")));
  await goat.handleMessage(msg("/claim"));
  assert.ok(texts(sent).some((t) => t.includes("already claimed")));
  const rec = await goat.usersData.get(USER);
  assert.equal(rec.data.money, 500);
});

test("kick: role 1 + threadsData adminIDs + api.removeUserFromGroup + SyntaxError", async () => {
  const { goat, sent } = await setup();

  await goat.handleMessage(msg("/kick @x", { mentioned: [`${ADMIN}@s.whatsapp.net`] }));
  assert.ok(texts(sent).some((t) => t.includes('Only group admins can use "kick"')));

  await goat.handleMessage(msg("/kick", { from: ADMIN }));
  assert.ok(texts(sent).some((t) => t.includes("Incorrect Syntax") && t.includes("/help kick")));

  await goat.handleMessage(msg("/kick @x", { from: ADMIN, mentioned: [`${USER}@s.whatsapp.net`] }));
  const upd = sent.find((s) => s.groupUpdate);
  assert.equal(upd.groupUpdate.action, "remove");
  assert.deepEqual(upd.groupUpdate.participants, [`${USER}@s.whatsapp.net`]);
  assert.ok(texts(sent).some((t) => t.includes(`kicked ${USER}`)));
});

test("onChat without prefix + getLang %1, onStart also runs", async () => {
  const { goat, sent } = await setup();
  assert.equal(await goat.handleMessage(msg("hi bot")), false);
  assert.ok(texts(sent).some((t) => t.includes(`hello, your id is ${USER}`)));
  await goat.handleMessage(msg("/hello"));
  assert.equal(texts(sent).filter((t) => t.includes("hello, your id")).length, 2);
});

test("onReply: reply dispatch via global.GoatBot.onReply registration", async () => {
  const { goat, sent } = await setup();
  await goat.handleMessage(msg("/quiz"));
  const botMsgID = [...goat.onReply.keys()][0];
  assert.ok(botMsgID, "onReply was not registered");
  const handled = await goat.handleMessage(
    msg("4", { quoted: { id: botMsgID, participant: `${BOT}@s.whatsapp.net`, text: "2+2 = ?" } })
  );
  assert.equal(handled, true);
  assert.ok(texts(sent).some((t) => t === "correct!"));
});

test("onReaction: dispatch when a reaction arrives on a registered message", async () => {
  const { goat, sent } = await setup();
  await goat.handleMessage(msg("/react"));
  const botMsgID = [...goat.onReaction.keys()][0];
  await goat.handleReaction({
    key: { remoteJid: GROUP, participant: `${USER}@s.whatsapp.net`, id: "R1" },
    reaction: { text: "❤️", key: { id: botMsgID, remoteJid: GROUP } },
  });
  assert.ok(texts(sent).some((t) => t.includes("you reacted ❤️")));
});

test("welcome event: log:subscribe + threadsData settings + getLang", async () => {
  const { goat, sent } = await setup();
  await goat.handleGroupParticipants({
    id: GROUP, participants: [`${USER}@s.whatsapp.net`], action: "add", author: `${ADMIN}@s.whatsapp.net`,
  });
  assert.ok(texts(sent).some((t) => t.includes("hello new member")));
});

test("Facebook-only api gives a clear error, not fake success", async () => {
  const { goat, sent } = await setup();
  await goat.handleMessage(msg("/fbonly"));

  assert.ok(texts(sent).some((t) => /Error \[.*\][\s\S]*Cmd : "fbonly"[\s\S]*api\.getAppState is Facebook-specific/.test(t)));
});

test("data persist: reload from goatbot-data.json", async () => {
  const { goat, dir } = await setup();
  await goat.usersData.set(USER, { money: 999 }, "data");
  await goat.globalData.set("testkey", { value: 42 }, "data");
  goat.store.saveNow();
  const goat2 = new GoatBotCompat({
    sock: fakeSock([]), dataDir: dir,
    cmdsDir: path.join(here, "fixtures/goatbot/cmds"),
    eventsDir: path.join(here, "fixtures/goatbot/events"),
    logger: { log() {}, warn() {} },
  });
  assert.equal((await goat2.usersData.get(USER)).data.money, 999);
  assert.equal(await goat2.globalData.get("testkey", "data.value"), 42);
});
