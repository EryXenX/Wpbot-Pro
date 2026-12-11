// WhatsApp shim for GoatBot-Pro's Facebook `api` + `message` objects.
// What WhatsApp can really do is done via Baileys; Facebook-only
// things (getAppState, changeThreadColor...) give a clear error — no silent faking.

import fs from "node:fs";
import { jidNumber, toJid, isGroup } from "../../func/utils.js";

export const FB_ONLY = new Set([
  "getAppState", "getCookies", "changeAvatar", "changeThreadColor",
  "changeThreadEmoji", "getUID", "resolvePhotoUrl", "shareContact",
  "setOptions", "getThreadHistory",
]);

// threadID -> WhatsApp JID. Group threadIDs are kept as JIDs;
// for user threadIDs it's the number, we build the JID.
export function threadToJid(threadID) {
  const t = String(threadID || "");
  if (t.includes("@")) return t;
  return toJid(t);
}
export function userToJid(userID) {
  const u = String(userID || "");
  if (u.includes("@")) return u;
  return toJid(u);
}

function streamPath(att) {
  return att?.path || att?.filename || "";
}
function mediaKind(att) {
  const p = String(streamPath(att)).toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp)$/.test(p)) return "image";
  if (/\.(mp4|mov|mkv|webm)$/.test(p)) return "video";
  if (/\.(mp3|ogg|wav|m4a|opus)$/.test(p)) return "audio";
  if (Buffer.isBuffer(att)) {
    if (att[0] === 0x89 && att[1] === 0x50) return "image"; // PNG
    if (att[0] === 0xff && att[1] === 0xd8) return "image"; // JPEG
    if (att.subarray(0, 4).toString() === "GIF8") return "image";
    if (att.subarray(4, 8).toString() === "ftyp") return "video";
    if (att.subarray(0, 3).toString() === "ID3" || att[0] === 0xff) return "audio";
  }
  return "document";
}
async function attachmentBuffer(att) {
  if (Buffer.isBuffer(att)) return att;
  if (typeof att === "string") return fs.promises.readFile(att);
  if (att && typeof att.pipe === "function") {
    const chunks = [];
    for await (const c of att) chunks.push(c);
    return Buffer.concat(chunks);
  }
  if (att?.url) {
    const res = await fetch(att.url);
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error("attachment not understood (stream/buffer/path/url required)");
}

// GoatBot body (string | {body, attachment, mentions, sticker, url}) -> Baileys content
export async function toWaContent(body) {
  if (typeof body === "string") return { text: body };
  if (!body || typeof body !== "object") return { text: String(body ?? "") };
  const mentions = (body.mentions || [])
    .map((m) => userToJid(typeof m === "object" ? m.id : m))
    .filter(Boolean);
  const text = body.body || body.text || "";
  const atts = body.attachment ? [].concat(body.attachment) : [];
  if (body.sticker) {
    return { sticker: await attachmentBuffer(body.sticker), mentions };
  }
  if (!atts.length) return { text, mentions };
  // multiple attachments: first with caption, the rest sent by caller as separate messages
  const buf = await attachmentBuffer(atts[0]);
  const kind = mediaKind(atts[0]);
  const content = { [kind]: buf, mentions };
  if (kind !== "audio" && text) content.caption = text;
  if (kind === "document") content.fileName = String(streamPath(atts[0])).split("/").pop() || "file";
  content._extraAttachments = atts.slice(1);
  content._extraText = kind === "audio" ? text : "";
  return content;
}

export function makeApi(ctx) {
  // ctx: { sock(), keyStore, nameOf(id), botNumber(), antiban?, groupCache?, messageCache? }
  // ⚠️ GoatBot command sends also go through anti-ban queue/delay/guard —
  // before, these were direct sock.sendMessage (all 162 commands bypassed!)
  const sock = () => {
    const s = ctx.sock();
    if (!s) throw new Error("WhatsApp socket not connected yet");
    return s;
  };

  async function sendMessage(body, threadID, callback, messageID) {
    // overload: sendMessage(body, threadID, messageID) / (body, threadID, cb, messageID)
    if (typeof callback === "string") {
      messageID = callback;
      callback = null;
    }
    const jid = threadToJid(threadID);
    const content = await toWaContent(body);
    const extra = content._extraAttachments || [];
    const extraText = content._extraText || "";
    delete content._extraAttachments;
    delete content._extraText;
    const quotedKey = messageID ? ctx.keyStore.get(String(messageID)) : null;
    const rawSend = async (c, opts = {}) => {
      const sentMsg = await sock().sendMessage(jid, c, opts);
      if (sentMsg?.key) ctx.messageCache?.put(sentMsg.key, sentMsg.message || c);
      return sentMsg;
    };
    const guarded = async (c, opts = {}) => {
      if (!ctx.antiban) return rawSend(c, opts);
      const r = await ctx.antiban.send(
        { sock: sock(), chatJid: jid, text: c.text || c.caption || "", isReply: !!quotedKey },
        () => rawSend(c, opts));
      if (!r.sent) throw new Error(`anti-ban guard: ${r.reason} — message not sent`);
      return r.result;
    };
    const sent = await guarded(content, quotedKey ? { quoted: { key: quotedKey } } : {});
    const info = { messageID: sent?.key?.id || "", threadID: String(threadID) };
    if (sent?.key) ctx.keyStore.set(info.messageID, sent.key);
    for (const att of extra) {
      const c = await toWaContent({ attachment: att });
      delete c._extraAttachments; delete c._extraText;
      await guarded(c);
    }
    if (extraText) await guarded({ text: extraText });
    if (typeof callback === "function") callback(null, info);
    return info;
  }

  const picCache = new Map(); // jid -> {url, ts} don't fetch profilePictureUrl repeatedly
  async function picUrl(jid) {
    const hit = picCache.get(jid);
    if (hit && Date.now() - hit.ts < 3600000) return hit.url;
    let url = null;
    try { url = await sock().profilePictureUrl(jid, "image"); } catch {}
    picCache.set(jid, { url, ts: Date.now() });
    return url;
  }
  const api = {
    sendMessage,
    getCurrentUserID: () => ctx.botNumber(),
    async setMessageReaction(reaction, messageID, callback) {
      const key = ctx.keyStore.get(String(messageID));
      if (!key) throw new Error(`setMessageReaction: message ${messageID} not found`);
      await sock().sendMessage(key.remoteJid, { react: { text: reaction || "", key } });
      if (typeof callback === "function") callback(null);
    },
    async unsendMessage(messageID, callback) {
      const key = ctx.keyStore.get(String(messageID));
      if (!key) throw new Error(`unsendMessage: message ${messageID} not found`);
      await sock().sendMessage(key.remoteJid, { delete: key });
      if (typeof callback === "function") callback(null);
    },
    async removeUserFromGroup(userID, threadID) {
      const g = ctx.antiban?.checkGroupOp?.();
      if (g && !g.ok) throw new Error(`anti-ban guard: ${g.reason} — group op blocked`);
      return sock().groupParticipantsUpdate(threadToJid(threadID), [userToJid(userID)], "remove");
    },
    async addUserToGroup(userID, threadID) {
      const g = ctx.antiban?.checkGroupOp?.();
      if (g && !g.ok) throw new Error(`anti-ban guard: ${g.reason} — group op blocked`);
      return sock().groupParticipantsUpdate(threadToJid(threadID), [userToJid(userID)], "add");
    },
    async getThreadInfo(threadID) {
      const jid = threadToJid(threadID);
      if (!isGroup(jid)) {
        return { threadID: String(threadID), threadName: ctx.nameOf(jidNumber(jid)), isGroup: false,
                 participantIDs: [jidNumber(jid)], adminIDs: [] };
      }
      const meta = ctx.groupCache ? await ctx.groupCache.fetch(sock(), jid) : await sock().groupMetadata(jid);
      const participantIDs = (meta.participants || []).map((p) => jidNumber(p.id));
      const adminIDs = (meta.participants || [])
        .filter((p) => p.admin === "admin" || p.admin === "superadmin")
        .map((p) => jidNumber(p.id));
      let imageSrc = null;
      imageSrc = await picUrl(jid);
      return {
        threadID: String(threadID), threadName: meta.subject || "", isGroup: true,
        participantIDs, adminIDs, imageSrc,
        userInfo: participantIDs.map((id) => ({ id, name: ctx.nameOf(id) })),
      };
    },
    async getUserInfo(userIDs) {
      const out = {};
      for (const id of [].concat(userIDs)) {
        const num = jidNumber(userToJid(id));
        let thumbSrc = null;
        thumbSrc = await picUrl(userToJid(id));
        out[num] = { name: ctx.nameOf(num), firstName: (ctx.nameOf(num) || num).split(" ")[0], thumbSrc };
      }
      return out;
    },
    async setTitle(title, threadID) {
      return sock().groupUpdateSubject(threadToJid(threadID), String(title));
    },
    async changeGroupImage(image, threadID) {
      const buf = await attachmentBuffer(image);
      return sock().updateProfilePicture(threadToJid(threadID), buf);
    },
    async editMessage(body, messageID) {
      const key = ctx.keyStore.get(String(messageID));
      if (!key) throw new Error(`editMessage: message ${messageID} not found`);
      const text = typeof body === "string" ? body : body?.body || "";
      return sock().sendMessage(key.remoteJid, { text, edit: key });
    },
    async markAsRead(threadID) {
      const keys = [...ctx.keyStore.values()].filter((k) => k.remoteJid === threadToJid(threadID));
      if (keys.length && sock().readMessages) await sock().readMessages(keys.slice(-1));
    },
    async sendTypingIndicator(threadID, callback) {
      await sock().sendPresenceUpdate?.("composing", threadToJid(threadID));
      if (typeof callback === "function") callback(null);
      return () => sock().sendPresenceUpdate?.("paused", threadToJid(threadID));
    },
    // WhatsApp has no group nickname / thread color / emoji — instead of erroring,
    // no-op, so commands like welcome don't break midway
    async changeNickname() { return false; },
    async changeThreadColor() { return false; },
    async changeThreadEmoji() { return false; },
    // INBOX = groups the bot is in (groupFetchAllParticipating);
    // OTHER/PENDING folders don't exist on WhatsApp — empty list
    async getThreadList(limit, _timestamp, tags) {
      if (tags?.length && !tags.includes("INBOX")) return [];
      if (!ctx.sock()?.groupFetchAllParticipating) return [];
      // groupFetchAllParticipating is a heavy query — 5min cache
      if (api._threadListCache && Date.now() - api._threadListCache.ts < 300000)
        return api._threadListCache.value;
      const groups = await ctx.sock().groupFetchAllParticipating();
      for (const [gjid, meta] of Object.entries(groups || {})) ctx.groupCache?.set(gjid, meta);
      const list = Object.values(groups || {})
        .map((g) => ({
          threadID: g.id, name: g.subject || "", isGroup: true,
          participantIDs: (g.participants || []).map((p) => jidNumber(p.id)),
          adminIDs: (g.participants || [])
            .filter((p) => p.admin === "admin" || p.admin === "superadmin")
            .map((p) => jidNumber(p.id)),
        }))
        .slice(0, Math.max(0, Number(limit) || 100));
      api._threadListCache = { ts: Date.now(), value: list };
      return list;
    },
  };

  // Unknown api.* calls get a clear Facebook-specific error
  return new Proxy(api, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== "string") return undefined;
      return () => {
        throw new Error(`api.${prop} is Facebook-specific — not available on WhatsApp`);
      };
    },
  });
}

// GoatBot's message object: reply / send / unsend / reaction / err / SyntaxError
export function makeMessage(ctx, event, cmd) {
  const { api } = ctx;
  const guide = () => {
    const g = cmd?.config?.guide;
    const text = typeof g === "string" ? g : g?.en || g?.vi || cmd?.config?.usages || "";
    return text.replace(/\{pn\}/g, `${ctx.prefix}${cmd?.config?.name || ""}`) ||
      `Usage: ${ctx.prefix}${cmd?.config?.name || "command"}`;
  };
  return {
    reply: (body, callback) => api.sendMessage(body, event.threadID, callback, event.messageID),
    send: (body, callback) => api.sendMessage(body, event.threadID, callback),
    unsend: (messageID) => api.unsendMessage(messageID || event.messageID),
    reaction: (emoji, messageID) => api.setMessageReaction(emoji, messageID || event.messageID),
    err: (error) => api.sendMessage(`❌ ${error?.message || error}`, event.threadID, event.messageID),
    SyntaxError: () => api.sendMessage(ctx.syntaxText || guide(), event.threadID, event.messageID),
  };
}
