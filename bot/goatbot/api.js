import fs from "node:fs";
import { jidNumber, toJid, isGroup, isValidQuotedMessage, sendQuotedSafe, deleteKeyFor, isOwnJid } from "../../func/utils.js";
import { isOwner } from "../../func/config.js";

export const FB_ONLY = new Set([
  "getAppState", "getCookies", "changeAvatar", "changeThreadColor",
  "changeThreadEmoji", "getUID", "resolvePhotoUrl", "shareContact",
  "setOptions",
]);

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
    if (att[0] === 0x89 && att[1] === 0x50) return "image";
    if (att[0] === 0xff && att[1] === 0xd8) return "image";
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
    const res = await fetch(att.url, { signal: AbortSignal.timeout(20000) });
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error("attachment not understood (stream/buffer/path/url required)");
}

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

  const buf = await attachmentBuffer(atts[0]);
  if (buf.subarray(0, 4).toString() === "GIF8") {
    try {
      const sharp = (await import("sharp")).default;
      const webp = await sharp(buf, { animated: true }).webp().toBuffer();
      const content = { sticker: webp, mentions };
      if (text) content._extraText = text;
      content._extraAttachments = atts.slice(1);
      return content;
    } catch {}
  }
  const kind = mediaKind(atts[0]);
  const content = { [kind]: buf, mentions };
  if (kind !== "audio" && text) content.caption = text;
  if (kind === "document") content.fileName = String(streamPath(atts[0])).split("/").pop() || "file";
  content._extraAttachments = atts.slice(1);
  content._extraText = kind === "audio" ? text : "";
  return content;
}

export function makeApi(ctx) {

  const sock = () => {
    const s = ctx.sock();
    if (!s) throw new Error("WhatsApp socket not connected yet");
    return s;
  };

  async function sendMessage(body, threadID, callback, messageID, opts = {}) {

    if (typeof callback === "string") {
      if (messageID && typeof messageID === "object") opts = messageID;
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
    let quoted = messageID ? ctx.msgStore?.get(String(messageID)) : null;
    if (!isValidQuotedMessage(quoted) && quotedKey && ctx.messageCache?.map) {
      const cached = ctx.messageCache.map.get(`${quotedKey.remoteJid}:${quotedKey.id}`);
      if (cached) quoted = { key: quotedKey, message: cached };
    }
    if (!isValidQuotedMessage(quoted)) quoted = null;
    const rawSend = async (c, opts = {}) => {
      const { quoted: q, ...rest } = opts;
      const sentMsg = q
        ? await sendQuotedSafe(sock(), jid, c, q, rest)
        : await sock().sendMessage(jid, c, rest);
      if (sentMsg?.key) {
        ctx.messageCache?.put(sentMsg.key, sentMsg.message || c);
        if (isValidQuotedMessage(sentMsg)) ctx.msgStore?.set(String(sentMsg.key.id), sentMsg);
        ctx.onSent?.(sentMsg.key.id);
      }
      return sentMsg;
    };
    const guarded = async (c, opts = {}) => {
      if (!ctx.antiban) return rawSend(c, opts);
      const r = await ctx.antiban.send(
        { sock: sock(), chatJid: jid, text: c.text || c.caption || "", isReply: !!quoted, exempt: !!opts.exempt },
        () => rawSend(c, opts));
      if (!r.sent) throw new Error(`anti-ban guard: ${r.reason} — message not sent`);
      return r.result;
    };
    const sent = await guarded(content, quoted ? { quoted } : {});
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

  const picCache = new Map();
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
    async unsendMessage(messageID, callback, threadID) {
      if (typeof callback === "string") { threadID = callback; callback = null; }
      const stored = ctx.keyStore.get(String(messageID)) || ctx.msgStore?.get(String(messageID))?.key;
      const remoteJid = stored?.remoteJid || (threadID ? threadToJid(threadID) : null);
      if (!remoteJid || !messageID) throw new Error(`unsendMessage: message ${messageID} not found`);
      const own = !stored || stored.fromMe || isOwnJid(sock(), stored.participant) || ctx.isSent?.(messageID);
      if (!own) throw new Error("unsendMessage: can only unsend the bot's own messages");
      const key = deleteKeyFor(sock(), remoteJid, String(messageID), stored);
      await sock().sendMessage(remoteJid, { delete: key });
      ctx.keyStore.delete(String(messageID));
      ctx.msgStore?.delete(String(messageID));
      if (typeof callback === "function") callback(null);
    },
    async removeUserFromGroup(userID, threadID, callback) {
      try {
        const g = ctx.antiban?.checkGroupOp?.();
        if (g && !g.ok) throw new Error(`anti-ban guard: ${g.reason} — group op blocked`);
        const r = await sock().groupParticipantsUpdate(threadToJid(threadID), [userToJid(userID)], "remove");
        if (typeof callback === "function") callback(null, r);
        return r;
      } catch (err) {
        if (typeof callback === "function") { callback(err); return; }
        throw err;
      }
    },
    async addUserToGroup(userID, threadID, callback) {
      try {
        const g = ctx.antiban?.checkGroupOp?.();
        if (g && !g.ok) throw new Error(`anti-ban guard: ${g.reason} — group op blocked`);
        const r = await sock().groupParticipantsUpdate(threadToJid(threadID), [userToJid(userID)], "add");
        if (typeof callback === "function") callback(null, r);
        return r;
      } catch (err) {
        if (typeof callback === "function") { callback(err); return; }
        throw err;
      }
    },
    async getThreadHistory(threadID, amount = 50, _timestamp, callback) {
      if (typeof _timestamp === "function") { callback = _timestamp; }
      const jid = threadToJid(threadID);
      const out = [];
      const cache = ctx.messageCache;
      if (cache?.map) {
        for (const [key, message] of cache.map.entries()) {
          const [remoteJid, id] = [key.slice(0, key.lastIndexOf(":")), key.slice(key.lastIndexOf(":") + 1)];
          if (remoteJid !== jid) continue;
          const body = message?.conversation || message?.extendedTextMessage?.text ||
            message?.imageMessage?.caption || message?.videoMessage?.caption || "";
          const meta = cache.meta?.get(key);
          const senderID = meta?.fromMe ? ctx.botNumber() : jidNumber(meta?.participant || remoteJid);
          out.push({ messageID: id, threadID: String(threadID), senderID, body, timestamp: 0, attachments: [] });
        }
      }
      const result = out.slice(-Math.max(0, Number(amount) || 50));
      if (typeof callback === "function") callback(null, result);
      return result;
    },
    async httpGet(url, _qs, callback) {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      if (typeof callback === "function") callback(null, data);
      return data;
    },
    async httpPost(url, form, callback) {
      const isForm = form && typeof form === "object" && typeof form.getHeaders === "function";
      const res = await fetch(url, {
        method: "POST",
        headers: isForm ? form.getHeaders() : { "content-type": "application/x-www-form-urlencoded" },
        body: isForm ? form : new URLSearchParams(form || {}).toString(),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      if (typeof callback === "function") callback(null, data);
      return data;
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

    async changeNickname() { throw new Error("Nicknames are Facebook-specific — WhatsApp does not support changing member nicknames"); },
    async changeThreadColor() { return false; },
    async changeThreadEmoji() { return false; },

    async getThreadList(limit, _timestamp, tags) {
      if (tags?.length && !tags.includes("INBOX")) return [];
      if (!ctx.sock()?.groupFetchAllParticipating) return [];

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

export function makeMessage(ctx, event, cmd) {
  const { api } = ctx;
  const guide = () => {
    const g = cmd?.config?.guide;
    const text = typeof g === "string" ? g : g?.en || g?.vi || cmd?.config?.usages || "";
    return text.replace(/\{pn\}/g, `${ctx.prefix}${cmd?.config?.name || ""}`) ||
      `Usage: ${ctx.prefix}${cmd?.config?.name || "command"}`;
  };
  const exempt = !!event.fromMe || isOwner(event.senderID);
  return {
    reply: (body, callback) => api.sendMessage(body, event.threadID, callback, event.messageID, { exempt }),
    send: (body, callback) => api.sendMessage(body, event.threadID, callback, undefined, { exempt }),
    unsend: (messageID) => api.unsendMessage(messageID || event.messageID, event.threadID),
    reaction: (emoji, messageID) => api.setMessageReaction(emoji, messageID || event.messageID),
    err: (error) => api.sendMessage(`❌ ${error?.message || error}`, event.threadID, event.messageID, { exempt: true }),
    SyntaxError: () => api.sendMessage(ctx.syntaxText || guide(), event.threadID, event.messageID),
  };
}
