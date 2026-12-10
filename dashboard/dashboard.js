// GoatBot-Pro dashBoard + serverUptime-এর WhatsApp equivalent (হালকা সংস্করণ):
// - serverUptime.enable: GET /health -> {status:"ok", uptime} (uptime monitor)
// - dashBoard.enable + env DASHBOARD_TOKEN: token দিয়ে status page
//   (bot name, prefix, command list, database type, anti-ban অবস্থা)।
// GoatBot dashboard-এর register/login/verify-fbid flow WhatsApp-এ প্রযোজ্য না।

import http from "node:http";

function sendJson(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}

export function startDashboard({ config, commands, startedAt, logger, getStatus }) {
  const dashOn = config.dashBoard?.enable && config.dashboardToken;
  const uptimeOn = config.serverUptime?.enable;
  if (config.dashBoard?.enable && !config.dashboardToken) {
    logger?.warn?.("dashBoard.enable=true কিন্তু env DASHBOARD_TOKEN নাই — dashboard চালু হলো না");
  }
  if (!dashOn && !uptimeOn) return null;
  const port = dashOn ? config.dashBoard.port || 12001 : config.serverUptime.port || 3001;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health") {
      return sendJson(res, 200, { status: "ok", uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });
    }
    if (!dashOn) return sendJson(res, 404, { error: "not found" });
    const token = req.headers["x-dashboard-token"] || url.searchParams.get("token") || "";
    if (token !== config.dashboardToken) return sendJson(res, 401, { error: "unauthorized" });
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
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(
        `<!doctype html><title>${config.botName} Dashboard</title>` +
          `<h1>${config.botName}</h1><p>Prefix: ${config.prefix} · Database: ${config.database.type}</p>` +
          `<p>API: <code>/api/status?token=...</code> · Health: <code>/health</code></p>`
      );
    }
    return sendJson(res, 404, { error: "not found" });
  });
  server.listen(port, () => logger?.info?.({ port }, "dashboard/health server চালু"));
  server.on("error", (err) => logger?.warn?.({ err: String(err) }, "dashboard server error"));
  return server;
}
