import http from "node:http";
import crypto from "node:crypto";
import { pairingState, setMaskedNumber, setPairingError, clearPairingError } from "../func/pairing-state.js";
import { normalizePhone } from "../func/phone.js";
import { getRecentLogs } from "../logger/logger.js";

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

export function startDashboard({ config, commands, commandCount, eventCount, startedAt, logger, getStatus, onPairingNumber, onSelfTest, uptimeIntervalMs = 30000 }) {
  const dashOn = config.dashBoard?.enable && config.dashboardToken;
  const onRender = !!(process.env.RENDER || process.env.RENDER_EXTERNAL_URL || process.env.RENDER_EXTERNAL_HOSTNAME);
  const uptimeOn = config.serverUptime?.enable || onRender || !!process.env.PORT;
  const socketCfg = config.serverUptime?.socket || {};
  const socketOn = !!(uptimeOn && socketCfg.enable && socketCfg.verifyToken);
  if (config.dashBoard?.enable && !config.dashboardToken) {
    logger?.warn?.("Dashboard enabled but DASHBOARD_TOKEN env missing - dashboard not started");
  }
  if (uptimeOn && socketCfg.enable && !socketCfg.verifyToken) {
    logger?.warn?.("Uptime socket enabled but UPTIME_SOCKET_TOKEN missing - socket channel not started");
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
    if (req.method === "POST" && url.pathname === "/selftest") {
      const ip = req.socket.remoteAddress || "";
      if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip)) return sendJson(res, 403, { error: "localhost only" });
      if (!onSelfTest) return sendJson(res, 503, { error: "selftest unavailable" });
      onSelfTest()
        .then((report) => sendJson(res, 200, report))
        .catch((err) => sendJson(res, 500, { error: String(err?.message || err) }));
      return;
    }
    if (url.pathname === "/logs") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      return res.end(getRecentLogs(50).join("\n"));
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
        const number = normalizePhone(form.get("number") || "");
        if (!pairingState.needsNumber || pairingState.status === "connected" || !onPairingNumber) {
          return sendJson(res, 409, { error: "pairing is not open" });
        }
        rec.count++;
        pairAttempts.set(ip, rec);
        if (!number) {
          setPairingError("Enter a valid WhatsApp number, for example 018XXXXXXXX or 88018XXXXXXXX");
          res.writeHead(303, { location: "/" });
          return res.end();
        }
        clearPairingError();
        setMaskedNumber(number);
        pairingState.needsNumber = false;
        res.writeHead(303, { location: "/" });
        res.end();
        try { await onPairingNumber(number); } catch (err) { logger?.warn?.(`Pairing request failed: ${err}`); setPairingError("Pairing code request failed. Check the number and try again."); }
      });
      return;
    }
    if (url.pathname === "/") {
      const connected = pairingState.status === "connected";
      const code = pairingState.code;
      const needsNumber = !connected && !code && pairingState.needsNumber;
      const errMsg = pairingState.error || (url.searchParams.get("e") === "2" ? "Enter a valid WhatsApp number" : "");
      const shown = code ? esc(code.replace(/(.{4})(?=.)/g, "$1-")) : "";
      const up = Math.floor((Date.now() - startedAt) / 1000);
      const upText = [up / 3600, (up % 3600) / 60, up % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
      const cmdCount = commandCount || new Set([...(commands?.values() || [])].map((c) => c.config.name)).size;
      const card = (big, small) => `<div class="card"><b>${esc(big)}</b><span>${esc(small)}</span></div>`;
      const icon = {
        github: '<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>',
        instagram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.15" fill="currentColor" stroke="none"/></svg>',
        facebook: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21.9v-7.4h2.5l.4-2.9h-2.9V9.7c0-.84.23-1.41 1.44-1.41h1.54V5.7c-.27-.04-1.18-.12-2.25-.12-2.22 0-3.74 1.36-3.74 3.85v2.17H8v2.9h2.5v7.4h3Z"/></svg>',
        telegram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.9 4.55 19.03 19.3c-.22 1.02-.83 1.27-1.68.79l-4.64-3.42-2.24 2.16c-.25.25-.46.46-.94.46l.34-4.8 8.74-7.9c.38-.34-.08-.52-.59-.19L7.2 13.2 2.55 11.75c-1.01-.32-1.03-1.01.21-1.5l18.18-7.01c.84-.31 1.58.2 1.31 1.31Z"/></svg>',
        youtube: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81ZM9.55 15.57V8.43L15.82 12l-6.27 3.57Z"/></svg>',
      };
      const follow = (label, href, cls, ic) => `<a class="btn ${cls}" href="${href}" target="_blank" rel="noopener">${ic}<span>${label}</span></a>`;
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
          `.btn{display:flex;align-items:center;justify-content:center;gap:8px;text-align:center;padding:11px;border-radius:12px;color:#fff;font-weight:700;text-decoration:none;font-size:14px}` +
          `.btn svg{flex:none}.gh{background:#24292f}.ig{background:linear-gradient(45deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888)}.fb{background:#1877f2}.tg{background:#229ed9}.yt{background:#ff0000;grid-column:1/-1}` +
          `.touch{font-weight:700;margin:14px 0 8px;font-size:15px}` +
          `.logs{margin:14px 0}.logbox{background:#0b141a;border:1px solid #222d34;border-radius:14px;padding:12px;max-height:320px;overflow:auto;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;line-height:1.55;color:#aebac1;white-space:pre-wrap;word-break:break-word;margin:0}` +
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
                `<input name="number" type="tel" inputmode="numeric" placeholder="WhatsApp number, e.g. 018XXXXXXXX" required>` +
                `<button type="submit">Get pairing code</button></form>` +
                `<div class="hint">The number is never shown on this page</div>`
              : code
              ? `<div class="label">PAIRING CODE</div><div class="code">${shown}</div>` +
                `<div class="hint">WhatsApp &gt; Linked Devices &gt; Link with phone number</div>` +
                (pairingState.maskedNumber ? `<div class="hint">Pairing ${esc(pairingState.maskedNumber)}</div>` : "")
              : `<div class="label">PAIRING CODE</div><div class="code">...</div><div class="hint">${pairingState.maskedNumber ? `Pairing ${esc(pairingState.maskedNumber)}` : "Waiting for pairing code"}</div>`) +
          `</div><div class="grid">` +
          card(cmdCount || "-", "Commands") +
          card(eventCount ?? 6, "Events") +
          card(`Prefix ${config.prefix}`, `Type ${config.prefix}help in group`) +
          card("Anti-Ban", "Human delay + warmup") +
          `</div><p class="about">GoatBot-Pro compatible WhatsApp bot. All commands and events work in groups and inbox, with economy, group admin, welcome, anti-link and more.</p>` +
          `<div class="touch">Get in touch</div><div class="follow">` +
          follow("GitHub", "https://github.com/EryXenX", "gh", icon.github) +
          follow("Instagram", "https://instagram.com/eryxenx.dev", "ig", icon.instagram) +
          follow("Facebook", "https://facebook.com/eryxenx.xyz", "fb", icon.facebook) +
          follow("Telegram", "https://t.me/eryxenx", "tg", icon.telegram) +
          follow("YouTube", "https://youtube.com/@Eryxenx", "yt", icon.youtube) +
          `</div><div class="logs"><div class="touch">Logs</div><pre class="logbox" id="logbox">${esc(getRecentLogs(50).join("\n") || "No logs yet")}</pre></div>` +
          `<div class="foot">Uptime ${upText} · v1.0.0 · github.com/EryXenX/Wpbot-Pro</div>` +
          `</div><script>const lb=document.getElementById("logbox");const upd=()=>fetch("/logs").then(r=>r.text()).then(t=>{lb.textContent=t||"No logs yet";lb.scrollTop=lb.scrollHeight}).catch(()=>{});lb.scrollTop=lb.scrollHeight;setInterval(upd,5000);</script></body></html>`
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
  server.listen(port, () => logger?.success?.(`Dashboard/health server: http://localhost:${port} (health: /health)`));
  server.on("error", (err) => logger?.error?.(`Dashboard/health server error: ${err}`));
  return server;
}
