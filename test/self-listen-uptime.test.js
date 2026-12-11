import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "../config.js";
import { handleGroupParticipants, handleReaction } from "../bot/handler.js";
import { Store } from "../database/store.js";
import { startDashboard } from "../dashboard/dashboard.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "wpbot-sle-"));
const BOT = "8801000000000@s.whatsapp.net";

function fakeSock(sent) {
  return {
    user: { id: "8801000000000:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => { sent.push({ jid, content }); return { key: { id: "m", remoteJid: jid } }; },
    groupMetadata: async () => ({ subject: "G", participants: [] }),
    groupParticipantsUpdate: async () => {},
  };
}

test("selfListenEvent=false: bot-authored add/remove + own reaction do not come in, others' do", async () => {
  const sent = [];
  const sock = fakeSock(sent);
  const store = new Store(tmp());
  const prev = config.selfListenEvent;
  config.selfListenEvent = false;
  try {

    await handleGroupParticipants({ sock, store, update: { id: "123@g.us", participants: ["8801222222222@s.whatsapp.net"], action: "add", author: BOT } });
    assert.equal(sent.length, 0);

    await handleGroupParticipants({ sock, store, update: { id: "123@g.us", participants: ["8801222222222@s.whatsapp.net"], action: "add", author: "8801111111111@s.whatsapp.net" } });
    assert.equal(sent.length, 1);

    await handleReaction({ sock, reaction: { key: { remoteJid: "123@g.us", participant: BOT, fromMe: true }, reaction: { text: "😡", key: { id: "x", remoteJid: "123@g.us" } } } });
    assert.equal(sent.length, 1);
  } finally { config.selfListenEvent = prev; }

  await handleReaction({ sock, reaction: { key: { remoteJid: "123@g.us", participant: BOT, fromMe: true }, reaction: { text: "😡", key: { id: "x", remoteJid: "123@g.us" } } } });
  assert.equal(sent.length, 2);
  assert.ok(sent[1].content.delete);
});

async function withServer(cfg, fn) {
  const server = startDashboard({ config: cfg, commands: new Map(), startedAt: Date.now(), uptimeIntervalMs: 50 });
  await new Promise((r) => server.once("listening", r));
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
}
const baseCfg = (socket) => ({
  botName: "T<Bot>", prefix: "/", language: "en", database: { type: "sqlite" },
  antiBan: { enable: true }, humanizer: { enable: true },
  dashBoard: { enable: false, port: 0 }, dashboardToken: "",
  serverUptime: { enable: true, port: 0, socket },
});

test("serverUptime.socket SSE: 401 without token, event stream with token, health intact", async () => {
  await withServer(baseCfg({ enable: true, channelName: "uptime", verifyToken: "s3cret" }), async (base) => {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/uptime/uptime`)).status, 401);
    assert.equal((await fetch(`${base}/uptime/uptime`, { headers: { "x-uptime-token": "wrong" } })).status, 401);
    const res = await fetch(`${base}/uptime/uptime`, { headers: { "x-uptime-token": "s3cret" } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const chunk = new TextDecoder().decode(value);
    assert.match(chunk, /event: uptime\ndata: \{"status":"ok","uptimeSec":\d+\}/);
    await reader.cancel();
  });
});

test("serverUptime.socket: no channel without token (fail-closed), bad channelName fallback", async () => {
  await withServer(baseCfg({ enable: true, channelName: "uptime", verifyToken: "" }), async (base) => {
    assert.equal((await fetch(`${base}/uptime/uptime?token=x`)).status, 404);
    assert.equal((await fetch(`${base}/health`)).status, 200);
  });
  await withServer(baseCfg({ enable: true, channelName: "../evil", verifyToken: "t" }), async (base) => {
    const res = await fetch(`${base}/uptime/uptime?token=t`);
    assert.equal(res.status, 200);
    await res.body.cancel();
  });
});
