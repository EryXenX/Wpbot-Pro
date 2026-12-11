// WhatsApp equivalent (light version) of GoatBot-Pro dashBoard + serverUptime:
// - serverUptime.enable: GET /health -> {status:"ok", uptime} (uptime monitor)
// - serverUptime.socket.enable: SSE channel instead of socket.io
//   GET /uptime/<channelName> (header x-uptime-token or ?token=),
//   sends `event: <channelName>` + uptime JSON every interval.
//   Without verifyToken (env UPTIME_SOCKET_TOKEN) the channel doesn't start.
// - dashBoard.enable + env DASHBOARD_TOKEN: token-protected status page/API
//   (bot name, prefix, command list, database type, anti-ban status).
// GoatBot dashboard's register/login/verify-fbid flow doesn't apply to WhatsApp.

import http from "node:http";
import crypto from "node:crypto";

function sendJson(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function tokenOk(given, expected) {
  if (!expected || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function startDashboard({ config, commands, startedAt, logger, getStatus, uptimeIntervalMs = 30000 }) {
  const dashOn = config.dashBoard?.enable && config.dashboardToken;
  const uptimeOn = config.serverUptime?.enable;
  const socketCfg = config.serverUptime?.socket || {};
  const socketOn = !!(uptimeOn && socketCfg.enable && socketCfg.verifyToken);
  if (config.dashBoard?.enable && !config.dashboardToken) {
    logger?.warn?.("dashBoard.enable=true but env DASHBOARD_TOKEN missing — dashboard not started");
  }
  if (uptimeOn && socketCfg.enable && !socketCfg.verifyToken) {
    logger?.warn?.("serverUptime.socket.enable=true but verifyToken/UPTIME_SOCKET_TOKEN missing — SSE channel not started");
  }
  if (!dashOn && !uptimeOn) return null;
  const port = dashOn ? config.dashBoard.port ?? 12001 : config.serverUptime.port ?? 3001;
  const channel = /^[A-Za-z0-9_-]+$/.test(socketCfg.channelName || "")
    ? socketCfg.channelName : "uptime";
  const uptimePayload = () =>
    JSON.stringify({ status: "ok", uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });
  let sseClients = 0;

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
    if (url.pathname === "/") {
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
