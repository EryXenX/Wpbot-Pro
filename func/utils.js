// Small helpers — JID, extracting message text, detecting links, parsing commands.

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

// Unwraps ephemeral/viewOnce/documentWithCaption wrapper to the real message
export function unwrapMessage(message) {
  let m = message || {};
  for (let i = 0; i < 5; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

// Extracts plain text from all message types
export function getText(msg) {
  const m = unwrapMessage(msg?.message);
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  ).trim();
}

const ATTACHMENT_TYPES = [
  ["imageMessage", "photo"], ["videoMessage", "video"],
  ["audioMessage", "audio"], ["documentMessage", "file"],
  ["stickerMessage", "sticker"],
];

// GoatBot-style attachment list from a Baileys message object.
// _wa holds the whole raw message, so getStreamsFromAttachment
// can download media via Baileys downloadMediaMessage (quoted too).
export function extractAttachments(message, { id = null, waMessage = null } = {}) {
  const m = unwrapMessage(message);
  const out = [];
  for (const [key, type] of ATTACHMENT_TYPES) {
    if (!m[key]) continue;
    out.push({
      type,
      ID: id,
      filename: m[key].fileName || null,
      mimetype: m[key].mimetype || null,
      caption: m[key].caption || null,
      url: null, // WhatsApp media URL not directly available
      _wa: waMessage,
    });
  }
  return out;
}

export function getSender(msg) {
  return msg?.key?.participant || msg?.key?.remoteJid || "";
}

// contextInfo of any sub-message (text/image/video/document/audio/
// sticker/buttons etc.), after unwrapping
function contextInfoOf(msg) {
  const m = unwrapMessage(msg?.message);
  for (const sub of Object.values(m)) {
    if (sub && typeof sub === "object" && sub.contextInfo) return sub.contextInfo;
  }
  return null;
}

export function getQuoted(msg) {
  const ctx = contextInfoOf(msg);
  if (!ctx?.quotedMessage) return null;
  return {
    message: ctx.quotedMessage,
    participant: ctx.participant || null,
    stanzaId: ctx.stanzaId || null,
  };
}

export function getMentioned(msg) {
  return contextInfoOf(msg)?.mentionedJid || [];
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
// Top 3 "› {prefix}{cmd}" lines within +1 of the best score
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
