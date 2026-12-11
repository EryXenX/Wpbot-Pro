import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCommand, hasLink, getText, toJid } from "../func/utils.js";
import { Store, DAY_MS } from "../database/store.js";
import { loadCommands, listByCategory } from "../bot/commandLoader.js";
import { handleMessage } from "../bot/handler.js";

test("parseCommand extracts name+args with prefix", () => {
  assert.deepEqual(parseCommand("/kick @user spam", "/"), {
    name: "kick",
    args: ["@user", "spam"],
    raw: "kick @user spam",
  });
  assert.equal(parseCommand("kick @user", "/"), null);
  assert.equal(parseCommand("/", "/"), null);
  assert.equal(parseCommand("/PING", "/").name, "ping");
});

test("hasLink detects links, not plain text", () => {
  assert.equal(hasLink("look https://example.com"), true);
  assert.equal(hasLink("join chat.whatsapp.com/abc"), true);
  assert.equal(hasLink("www.google.com"), true);
  assert.equal(hasLink("hello brother"), false);
});

test("getText / toJid", () => {
  assert.equal(getText({ message: { conversation: " hi " } }), "hi");
  assert.equal(getText({ message: { imageMessage: { caption: "cap" } } }), "cap");
  assert.equal(toJid("+880 1XXX-XXXXXX".replace(/X/g, "1")), "8801111111111@s.whatsapp.net");
  assert.equal(toJid(""), null);
});

test("economy: daily once, again after 24h", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
  const store = new Store(dir);
  const jid = "8801000000000@s.whatsapp.net";
  assert.equal(store.balance(jid), 0);
  const first = store.claimDaily(jid, 1_000_000, 250);
  assert.equal(first.ok, true);
  assert.equal(first.balance, 250);
  const second = store.claimDaily(jid, 1_000_000 + 1000, 250);
  assert.equal(second.ok, false);
  assert.ok(second.waitMs > 0);
  const third = store.claimDaily(jid, 1_000_000 + DAY_MS, 100);
  assert.equal(third.ok, true);
  assert.equal(third.balance, 350);
  store.saveNow();
  const reloaded = new Store(dir);
  assert.equal(reloaded.balance(jid), 350);
});

test("group setting default + toggle persist", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
  const store = new Store(dir);
  const g = "123@g.us";
  assert.equal(store.group(g).antilink, false);
  assert.equal(store.group(g).welcome, true);
  store.setGroup(g, "antilink", true);
  store.saveNow();
  assert.equal(new Store(dir).group(g).antilink, true);
});

test("all commands load, required ones present", async () => {
  const commands = await loadCommands();
  for (const name of [
    "help", "menu", "ping", "kick", "add", "promote", "demote",
    "antilink", "welcome", "balance", "daily", "sticker", "download",
  ]) {
    assert.ok(commands.has(name), `${name} command missing`);
  }
  assert.ok(commands.has("bal"), "alias bal missing");
  const cats = listByCategory(commands);
  assert.ok(cats.has("group") && cats.has("economy") && cats.has("media"));
});

test("handler: reply to /ping, GoatBot suggestion for unknown command", async () => {
  const commands = await loadCommands();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
  const store = new Store(dir);
  const sent = [];
  const sock = {
    sendMessage: async (jid, content) => sent.push({ jid, content }),
    groupMetadata: async () => ({ participants: [] }),
  };
  const base = {
    key: { remoteJid: "8801000000000@s.whatsapp.net", fromMe: false },
    message: { conversation: "/ping" },
  };
  await handleMessage({ sock, msg: base, commands, store, startedAt: Date.now() });
  assert.ok(sent.some((s) => String(s.content.text).includes("Pong")));

  sent.length = 0;
  await handleMessage({
    sock,
    msg: { ...base, message: { conversation: "/nosuchcmd" } },
    commands,
    store,
    startedAt: Date.now(),
  });
  assert.ok(sent.some((s) => String(s.content.text).includes("Command Not Found")));
});

test("handler: non-admin link deleted when anti-link is on", async () => {
  const commands = await loadCommands();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-bot-"));
  const store = new Store(dir);
  store.setGroup("999@g.us", "antilink", true);
  const sent = [];
  const sock = {
    sendMessage: async (jid, content) => sent.push(content),
    groupMetadata: async () => ({
      participants: [{ id: "8801999999999@s.whatsapp.net", admin: "admin" }],
    }),
  };
  await handleMessage({
    sock,
    msg: {
      key: { remoteJid: "999@g.us", participant: "8801000000000@s.whatsapp.net", fromMe: false, id: "x1" },
      message: { conversation: "join https://chat.whatsapp.com/abc" },
    },
    commands,
    store,
    startedAt: Date.now(),
  });
  assert.ok(sent.some((c) => c.delete), "delete was not sent");
  assert.ok(sent.some((c) => String(c.text || "").includes("anti-link")));
});
