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
      url: null,
      _wa: waMessage,
    });
  }
  return out;
}

export function getSender(msg) {
  const k = msg?.key || {};
  const cand = [k.participantAlt, k.participant, k.remoteJidAlt, k.remoteJid];
  return cand.find((j) => j && String(j).endsWith("@s.whatsapp.net")) || k.participant || k.remoteJid || "";
}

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

export function isValidQuotedMessage(quoted) {
  return !!(
    quoted &&
    quoted.key?.id &&
    quoted.key?.remoteJid &&
    quoted.message &&
    typeof quoted.message === "object" &&
    Object.keys(quoted.message).length
  );
}

export function ownJids(sock) {
  const out = [];
  for (const jid of [sock?.user?.id, sock?.user?.lid]) {
    if (!jid) continue;
    const [user, server] = String(jid).split("@");
    out.push(`${user.split(":")[0]}@${server || "s.whatsapp.net"}`);
  }
  return out;
}

export function isOwnJid(sock, jid) {
  if (!jid) return false;
  const num = jidNumber(jid);
  return ownJids(sock).some((own) => own === jid || jidNumber(own) === num);
}

export function deleteKeyFor(sock, remoteJid, id, existingKey = null) {
  const key = {
    remoteJid: existingKey?.remoteJid || remoteJid,
    id: existingKey?.id || id,
    fromMe: true,
  };
  if (isGroup(key.remoteJid)) {
    key.participant = existingKey?.participant && isOwnJid(sock, existingKey.participant)
      ? existingKey.participant
      : ownJids(sock).find((j) => j.endsWith("@lid")) || ownJids(sock)[0];
  }
  return key;
}

export async function sendQuotedSafe(sock, jid, content, quoted, opts = {}) {
  const isMedia = ["image", "video", "audio", "document", "sticker"].some((k) => content?.[k]);
  const attempts = isMedia ? 3 : 1;
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      if (i === 0 && isValidQuotedMessage(quoted)) {
        return await sock.sendMessage(jid, content, { ...opts, quoted });
      }
      return await sock.sendMessage(jid, content, opts);
    } catch (err) {
      lastErr = err;
      console.warn(`Send failed (try ${i + 1}/${attempts}): ${err?.message || err}`);
      if (i + 1 < attempts) await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw lastErr;
}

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
