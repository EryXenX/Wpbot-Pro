// Dashboard status view test — আসল local HTTP, WhatsApp login নাই।
import test from "node:test";
import assert from "node:assert/strict";
import { startDashboard } from "../dashboard/dashboard.js";

test("dashboard view: token ছাড়া 401, token-এ status+command list, escape হয়, token body-তে নাই", async () => {
  const config = {
    botName: "Wp<script>bot",
    prefix: "/",
    language: "bn",
    database: { type: "sqlite" },
    antiBan: { enable: true },
    humanizer: { enable: true },
    dashBoard: { enable: true, port: 0 },
    dashboardToken: "secret-token-123",
    serverUptime: { enable: false },
  };
  const commands = new Map([
    ["ping", { config: { name: "ping" } }],
    ["evil", { config: { name: "<img src=x>" } }],
  ]);
  const server = startDashboard({
    config, commands, startedAt: Date.now() - 3661000,
    logger: null, getStatus: () => ({ warmup: true }),
  });
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/`)).status, 401);
    assert.equal((await fetch(`${base}/`, { headers: { "x-dashboard-token": "wrong" } })).status, 401);

    const res = await fetch(`${base}/`, { headers: { "x-dashboard-token": "secret-token-123" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    const html = await res.text();
    assert.match(html, /Wp&lt;script&gt;bot/);
    assert.match(html, /\/ping/);
    assert.match(html, /&lt;img src=x&gt;/);
    assert.match(html, /1h 1m/);
    assert.match(html, /Warmup<\/th><td>yes/);
    assert.ok(!html.includes("secret-token-123"), "token HTML body-তে থাকবে না");
    assert.ok(!html.includes("<script>bot"), "botName unescaped থাকবে না");

    const api = await fetch(`${base}/api/status`, { headers: { "x-dashboard-token": "secret-token-123" } });
    const json = await api.json();
    assert.equal(json.warmup, true);
    assert.deepEqual(json.commands, ["<img src=x>", "ping"]);
  } finally {
    server.close();
  }
});
