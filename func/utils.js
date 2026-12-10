// ছোট helper — JID, message text বের করা, link ধরা, command parse।

export function jidNumber(jid) {
  return String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

export function toJid(number) {
  const clean = String(number || "").replace(/\D/g, "");
  return clean ? `${clean}@s.whatsapp.net` : null;
}

export function isGroup(jid) {
  return String(jid || "").endsWith("@g.us");
}

// সব ধরনের message থেকে plain text বের করে
export function getText(msg) {
  const m = msg?.message || {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  ).trim();
}

export function getSender(msg) {
  return msg?.key?.participant || msg?.key?.remoteJid || "";
}

export function getQuoted(msg) {
  const ctx =
    msg?.message?.extendedTextMessage?.contextInfo ||
    msg?.message?.imageMessage?.contextInfo ||
    msg?.message?.videoMessage?.contextInfo ||
    null;
  if (!ctx?.quotedMessage) return null;
  return {
    message: ctx.quotedMessage,
    participant: ctx.participant || null,
    stanzaId: ctx.stanzaId || null,
  };
}

export function getMentioned(msg) {
  const ctx = msg?.message?.extendedTextMessage?.contextInfo;
  return ctx?.mentionedJid || [];
}

// "/kick @user reason" -> { name: "kick", args: ["@user", "reason"] }
export function parseCommand(text, prefix) {
  if (!text || !prefix || !text.startsWith(prefix)) return null;
  const body = text.slice(prefix.length).trim();
  if (!body) return null;
  const parts = body.split(/\s+/);
  return { name: parts[0].toLowerCase(), args: parts.slice(1), raw: body };
}

const LINK_RE =
  /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/|t\.me\/|discord\.gg\/|bit\.ly\/|tinyurl\.com\/)/i;

export function hasLink(text) {
  return LINK_RE.test(String(text || ""));
}

export function formatMoney(n) {
  return `${Number(n || 0).toLocaleString("en-US")} 🪙`;
}

export function uptimeText(startedAt = Date.now()) {
  const sec = Math.floor((Date.now() - startedAt) / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

// GoatBot-Pro commandNotFound suggestion: Levenshtein + substring bonus,
// সেরা score-এর +1-এর মধ্যে top 3টা "› {prefix}{cmd}" line
export function commandSuggestions(input, allCommands, prefix) {
  const leven = (a, b) => {
    const dp = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (_, j) => i || j));
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    return dp[a.length][b.length];
  };
  const inp = String(input || "").toLowerCase();
  const scored = [...allCommands].map((cmd) => {
    const c = String(cmd).toLowerCase();
    const bonus = inp.includes(c) || c.includes(inp) ? -100 : 0;
    return { cmd: c, score: leven(inp, c) + bonus };
  }).sort((a, b) => a.score - b.score);
  if (!scored.length) return [];
  const best = scored[0].score;
  return scored.filter((s) => s.score <= best + 1).slice(0, 3).map((s) => `› ${prefix}${s.cmd}`);
}
