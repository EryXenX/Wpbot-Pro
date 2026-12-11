import http from "node:http";
import crypto from "node:crypto";
import { pairingState, setMaskedNumber } from "../func/pairing-state.js";

function sendJson(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function tokenOk(given, expected) {
  if (!expected || !given) return false;
  const a = crypto.createHash("sha256").update(String(given)).digest();
  const b = crypto.createHash("sha256").update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

export function startDashboard({ config, commands, startedAt, logger, getStatus, onPairingNumber, uptimeIntervalMs = 30000 }) {
  const dashOn = config.dashBoard?.enable && config.dashboardToken;
  const onRender = !!(process.env.RENDER || process.env.RENDER_EXTERNAL_URL || process.env.RENDER_EXTERNAL_HOSTNAME);
  const uptimeOn = config.serverUptime?.enable || onRender || !!process.env.PORT;
  const socketCfg = config.serverUptime?.socket || {};
  const socketOn = !!(uptimeOn && socketCfg.enable && socketCfg.verifyToken);
  if (config.dashBoard?.enable && !config.dashboardToken) {
    logger?.warn?.("dashBoard.enable=true but env DASHBOARD_TOKEN missing — dashboard not started");
  }
  if (uptimeOn && socketCfg.enable && !socketCfg.verifyToken) {
    logger?.warn?.("serverUptime.socket.enable=true but verifyToken/UPTIME_SOCKET_TOKEN missing — SSE channel not started");
  }
  if (!dashOn && !uptimeOn) return null;
  const port = Number(process.env.PORT) || (dashOn ? config.dashBoard.port ?? 12001 : config.serverUptime.port ?? 3001);
  const channel = /^[A-Za-z0-9_-]+$/.test(socketCfg.channelName || "")
    ? socketCfg.channelName : "uptime";
  const uptimePayload = () =>
    JSON.stringify({ status: "ok", uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });
  let sseClients = 0;
  const pairAttempts = new Map();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health") {
      return sendJson(res, 200, { status: "ok", uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });
    }
    if (socketOn && url.pathname === `/uptime/${channel}`) {
      const token = req.headers["x-uptime-token"] || url.searchParams.get("token") || "";
      if (!tokenOk(token, socketCfg.verifyToken)) return sendJson(res, 401, { error: "unauthorized" });
      if (sseClients >= 20) return sendJson(res, 503, { error: "too many clients" });
      sseClients++;
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      const push = () => res.write(`event: ${channel}\ndata: ${uptimePayload()}\n\n`);
      push();
      const timer = setInterval(push, uptimeIntervalMs);
      timer.unref?.();
      req.on("close", () => { clearInterval(timer); sseClients--; });
      return;
    }
    if (req.method === "POST" && url.pathname === "/pair") {
      const ip = req.socket.remoteAddress || "unknown";
      const now = Date.now();
      const rec = pairAttempts.get(ip) || { count: 0, resetAt: now + 600000 };
      if (now > rec.resetAt) { rec.count = 0; rec.resetAt = now + 600000; }
      if (rec.count >= 5) return sendJson(res, 429, { error: "too many attempts, try again later" });
      let body = "";
      req.on("data", (chunk) => { body += chunk; if (body.length > 2048) req.destroy(); });
      req.on("end", async () => {
        const form = new URLSearchParams(body);
        const number = String(form.get("number") || "").replace(/\D/g, "");
        if (!pairingState.needsNumber || pairingState.status === "connected" || !onPairingNumber) {
          return sendJson(res, 409, { error: "pairing is not open" });
        }
        rec.count++;
        pairAttempts.set(ip, rec);
        if (!/^\d{8,15}$/.test(number)) {
          res.writeHead(303, { location: "/?e=2" });
          return res.end();
        }
        setMaskedNumber(number);
        pairingState.needsNumber = false;
        res.writeHead(303, { location: "/" });
        res.end();
        try { await onPairingNumber(number); } catch (err) { logger?.warn?.({ err: String(err) }, "pairing request failed"); }
      });
      return;
    }
    if (url.pathname === "/") {
      const connected = pairingState.status === "connected";
      const code = pairingState.code;
      const needsNumber = !connected && !code && pairingState.needsNumber;
      const errMsg = url.searchParams.get("e") === "2" ? "Enter a valid number with country code" : "";
      const shown = code ? esc(code.replace(/(.{4})(?=.)/g, "$1-")) : "";
      const up = Math.floor((Date.now() - startedAt) / 1000);
      const upText = [up / 3600, (up % 3600) / 60, up % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
      const cmdCount = new Set([...(commands?.values() || [])].map((c) => c.config.name)).size;
      const card = (big, small) => `<div class="card"><b>${esc(big)}</b><span>${esc(small)}</span></div>`;
      const follow = (label, href) => `<a class="btn" href="${href}" target="_blank" rel="noopener">${label}</a>`;
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
      });
      return res.end(
        `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
          `<meta name="viewport" content="width=device-width,initial-scale=1">` +
          `${needsNumber ? "" : '<meta http-equiv="refresh" content="5">'}` +
          `<title>${esc(config.botName)}</title><link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20128%20128%22%3E%0A%20%20%3Cpath%20fill%3D%22%2325D366%22%20d%3D%22M64%206a58%2058%200%200%200-50%2088.5L6%20122l28.3-7.4A58%2058%200%201%200%2064%206z%22/%3E%0A%20%20%3Cpath%20fill%3D%22%23fff%22%20d%3D%22M64%2018a46%2046%200%200%200-39.6%2070.2l-4.9%2017.3%2017.8-4.7A46%2046%200%201%200%2064%2018z%22%20opacity%3D%22.18%22/%3E%0A%20%20%3Ctext%20x%3D%2264%22%20y%3D%2282%22%20font-family%3D%22Arial%2CHelvetica%2Csans-serif%22%20font-size%3D%2256%22%20font-weight%3D%22800%22%20fill%3D%22%23fff%22%20text-anchor%3D%22middle%22%3EW%3C/text%3E%0A%3C/svg%3E"><style>` +
          `*{box-sizing:border-box}body{font-family:system-ui,sans-serif;margin:0;padding:20px 14px;background:#0b141a;color:#e9edef}` +
          `.wrap{max-width:420px;margin:0 auto;padding:22px;background:#111b21;border:1px solid #222d34;border-radius:20px}` +
          `.head{text-align:center}.logo{display:flex;justify-content:center}` +
          `h1{margin:12px 0 2px;font-size:26px}.sub{margin:0;color:#8696a0;font-size:13px}` +
          `.pill{display:inline-block;margin-top:10px;padding:4px 12px;border-radius:999px;background:#25d36622;color:#25d366;font-size:12px;font-weight:700}` +
          `.codebox{margin:18px 0;padding:16px;text-align:center;border:2px dashed #2a3942;border-radius:16px}` +
          `.label{font-size:12px;color:#8696a0;letter-spacing:2px}.code{font-size:34px;font-weight:800;letter-spacing:3px;margin:6px 0;user-select:all}` +
          `.hint{font-size:12px;color:#8696a0}.ok{color:#25d366;font-size:26px;font-weight:800;margin:6px 0}` +
          `.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.card{padding:12px;border:1px solid #222d34;border-radius:14px;font-size:13px}` +
          `.card b{display:block;font-size:16px}.card span{color:#8696a0}` +
          `.about{font-size:13px;color:#aebac1;line-height:1.6}` +
          `.follow{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}` +
          `.btn{display:block;text-align:center;padding:11px;border-radius:12px;background:#25d366;color:#06281a;font-weight:700;text-decoration:none;font-size:14px}` +
          `.foot{text-align:center;font-size:12px;color:#8696a0}
          input{width:100%;padding:12px;margin:6px 0;border-radius:12px;border:1px solid #2a3942;background:#0b141a;color:#e9edef;font-size:16px}
          button{width:100%;padding:12px;margin-top:8px;border:0;border-radius:12px;background:#25d366;color:#06281a;font-weight:800;font-size:15px;cursor:pointer}
          .err{color:#f15c6d;font-size:13px;margin:6px 0}</style></head><body><div class="wrap">` +
          `<div class="head"><div class="logo"><svg width="72" height="72" role="img" aria-label="Wpbot-Pro logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <path fill="#25D366" d="M64 6a58 58 0 0 0-50 88.5L6 122l28.3-7.4A58 58 0 1 0 64 6z"/>
  <path fill="#fff" d="M64 18a46 46 0 0 0-39.6 70.2l-4.9 17.3 17.8-4.7A46 46 0 1 0 64 18z" opacity=".18"/>
  <text x="64" y="82" font-family="Arial,Helvetica,sans-serif" font-size="56" font-weight="800" fill="#fff" text-anchor="middle">W</text>
</svg></div><h1>${esc(config.botName)}</h1>` +
          `<p class="sub">WhatsApp Bot by EryXenX</p>` +
          `<span class="pill">&#9679; ${connected ? "Connected" : "Waiting for pairing"}</span></div>` +
          `<div class="codebox">` +
          (connected
            ? `<div class="ok">Connected</div><div class="hint">Bot is online and ready</div>`
            : needsNumber
              ? `<div class="label">PAIR THIS BOT</div>` +
                (errMsg ? `<div class="err">${esc(errMsg)}</div>` : "") +
                `<form method="POST" action="/pair" autocomplete="off">` +
                `<input name="number" type="tel" inputmode="numeric" placeholder="WhatsApp number with country code" required>` +
                `<button type="submit">Get pairing code</button></form>` +
                `<div class="hint">The number is never shown on this page</div>`
              : code
              ? `<div class="label">PAIRING CODE</div><div class="code">${shown}</div>` +
                `<div class="hint">WhatsApp &gt; Linked Devices &gt; Link with phone number</div>` +
                (pairingState.maskedNumber ? `<div class="hint">Pairing ${esc(pairingState.maskedNumber)}</div>` : "")
              : `<div class="label">PAIRING CODE</div><div class="code">...</div><div class="hint">${pairingState.maskedNumber ? `Pairing ${esc(pairingState.maskedNumber)}` : "Waiting for pairing code"}</div>`) +
          `</div><div class="grid">` +
          card(cmdCount || "-", "Commands") +
          card(6, "Events") +
          card(`Prefix ${config.prefix}`, `Type ${config.prefix}help in group`) +
          card("Anti-Ban", "Human delay + warmup") +
          `</div><p class="about">GoatBot-Pro compatible WhatsApp bot. All commands and events work in groups and inbox, with economy, group admin, welcome, anti-link and more.</p>` +
          `<div class="follow">` +
          follow("GitHub", "https://github.com/EryXenX") +
          follow("Instagram", "https://instagram.com/eryxenx.dev") +
          follow("Facebook", "https://facebook.com/eryxenx.xyz") +
          follow("Telegram", "https://t.me/eryxenx") +
          `</div><div class="foot">Uptime ${upText} · v1.0.0 · github.com/EryXenX/Wpbot-Pro</div>` +
          `</div></body></html>`
      );
    }
    if (!dashOn) return sendJson(res, 404, { error: "not found" });
    const token = req.headers["x-dashboard-token"] || url.searchParams.get("token") || "";
    if (!tokenOk(token, config.dashboardToken)) return sendJson(res, 401, { error: "unauthorized" });
    if (url.pathname === "/api/status") {
      return sendJson(res, 200, {
        botName: config.botName,
        prefix: config.prefix,
        language: config.language,
        database: config.database.type,
        antiBan: config.antiBan?.enable !== false,
        humanizer: config.humanizer?.enable !== false,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        commands: [...new Set([...(commands?.values() || [])].map((c) => c.config.name))].sort(),
        ...(getStatus ? getStatus() : {}),
      });
    }
    if (url.pathname === "/dashboard") {
      const names = [...new Set([...(commands?.values() || [])].map((c) => c.config.name))].sort();
      const up = Math.floor((Date.now() - startedAt) / 1000);
      const upText = `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m ${up % 60}s`;
      const extra = getStatus ? getStatus() : {};
      const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
      });
      return res.end(
        `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
          `<meta name="viewport" content="width=device-width,initial-scale=1">` +
          `<title>${esc(config.botName)} Dashboard</title>` +
          `<style>body{font-family:system-ui,sans-serif;margin:1rem;max-width:44rem}` +
          `table{border-collapse:collapse}th,td{border:1px solid #8884;padding:.35rem .6rem;text-align:left}` +
          `ul{columns:3;padding-left:1.1rem}</style></head><body>` +
          `<h1>${esc(config.botName)}</h1><table>` +
          row("Prefix", config.prefix) +
          row("Language", config.language) +
          row("Database", config.database.type) +
          row("Anti-ban", config.antiBan?.enable !== false ? "on" : "off") +
          row("Humanizer", config.humanizer?.enable !== false ? "on" : "off") +
          row("Warmup", extra.warmup ? "yes" : "no") +
          row("Uptime", upText) +
          row("Commands", names.length) +
          `</table><h2>Commands</h2><ul>` +
          names.map((n) => `<li>${esc(config.prefix)}${esc(n)}</li>`).join("") +
          `</ul><p>API: <code>/api/status</code> (header <code>x-dashboard-token</code>) · Health: <code>/health</code></p>` +
          `</body></html>`
      );
    }
    return sendJson(res, 404, { error: "not found" });
  });
  server.listen(port, () => logger?.info?.({ port }, "dashboard/health server started"));
  server.on("error", (err) => logger?.warn?.({ err: String(err) }, "dashboard server error"));
  return server;
}
