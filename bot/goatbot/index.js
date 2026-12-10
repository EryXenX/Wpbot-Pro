// GoatBot-Pro compatibility layer — scripts/cmds + scripts/events-এ
// GoatBot-এর ফাইল হুবহু রেখে দিলেই WhatsApp-এ চলবে (যেগুলো Facebook-only
// API ব্যবহার করে না)। Hook: onStart / onChat / onEvent / onReply /
// onReaction / onLoad / onFirstChat। Context: api, message, event, args,
// usersData, threadsData, globalData, dashBoardData, getLang, role, prefix,
// commandName, envCommands, envEvents, envGlobal।

import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, isOwner } from "../../config.js";
import { getText, getSender, getQuoted, getMentioned, isGroup, jidNumber, parseCommand } from "../../func/utils.js";
import { GoatDataStore, makeDataLayers } from "./data.js";
import { makeApi, makeMessage } from "./api.js";
import { loadGoatDir } from "./loader.js";

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export class GoatBotCompat {
  constructor({ sock = null, dataDir = config.dataDir, cmdsDir, eventsDir, logger = console, backend = null, antiban = null } = {}) {
    this.antiban = antiban;
    this._sock = sock;
    this.logger = logger;
    this.cmdsDir = cmdsDir || path.join(rootDir, "scripts", "cmds");
    this.eventsDir = eventsDir || path.join(rootDir, "scripts", "events");
    this.commands = new Map(); // name/alias -> mod (global.GoatBot.commands)
    this.eventCommands = new Map();
    this.onReply = new Map(); // messageID -> { commandName, author, ... }
    this.onReaction = new Map();
    this.loadErrors = [];
    this.keyStore = new Map(); // messageID -> Baileys key (reaction/unsend/edit-এর জন্য)
    this.names = new Map(); // number -> pushName
    this.cooldowns = new Map();
    this.seenThreads = new Set();
    this.envCommands = config.configCommands?.envCommands || {};
    this.envEvents = config.configCommands?.envEvents || {};
    this.envGlobal = config.configCommands?.envGlobal || {};

    this.store = new GoatDataStore(dataDir, backend);
    const layers = makeDataLayers(this.store, {
      nameOf: (id) => this.names.get(jidNumber(id)) || null,
      threadInfo: async (jid) => {
        if (!this._sock) return null;
        const meta = await this._sock.groupMetadata(jid);
        return {
          threadName: meta.subject || "",
          participantIDs: (meta.participants || []).map((p) => jidNumber(p.id)),
          adminIDs: (meta.participants || [])
            .filter((p) => p.admin === "admin" || p.admin === "superadmin")
            .map((p) => jidNumber(p.id)),
        };
      },
      avatarUrl: async (id) => {
        const jid = String(id).includes("@") ? id : `${jidNumber(id)}@s.whatsapp.net`;
        return this._sock.profilePictureUrl(jid, "image");
      },
    });
    Object.assign(this, layers);
    this.api = makeApi({
      sock: () => this._sock,
      keyStore: this.keyStore,
      nameOf: (id) => this.names.get(jidNumber(id)) || String(id),
      botNumber: () => jidNumber(this._sock?.user?.id || ""),
    });
    this._installGlobals();
  }

  setSock(sock) {
    this._sock = sock;
  }

  _installGlobals() {
    // GoatBot command ফাইলগুলো global.GoatBot / global.utils / global.db ধরে নেয়
    global.GoatBot = {
      commands: this.commands,
      eventCommands: this.eventCommands,
      onReply: this.onReply,
      onReaction: this.onReaction,
      config: {
        prefix: config.prefix,
        nickNameBot: config.botName,
        adminBot: config.ownerNumbers,
        language: process.env.GOAT_LANG || "en",
      },
      reLoginBot: () => { throw new Error("reLoginBot Facebook-specific — WhatsApp-এ নাই"); },
    };
    global.utils = {
      getPrefix: () => config.prefix,
      log: (...a) => this.logger.log?.("[goatbot]", ...a),
      drive: { getFile: () => { throw new Error("global.utils.drive (Google Drive) WhatsApp bot-এ নাই"); } },
      splitPage: (arr, size) => {
        const pages = [];
        for (let i = 0; i < arr.length; i += size) pages.push(arr.slice(i, i + size));
        return pages;
      },
    };
    global.db = {
      usersData: this.usersData,
      threadsData: this.threadsData,
      globalData: this.globalData,
      dashBoardData: this.dashBoardData,
    };
    global.client = { dirConfigCommands: "", countDown: {} };
  }

  async load() {
    const cmds = await loadGoatDir(this.cmdsDir);
    const events = await loadGoatDir(this.eventsDir);
    this.loadErrors = [...cmds.errors, ...events.errors];
    for (const { file, mod } of cmds.loaded) {
      this.commands.set(mod.config.name.toLowerCase(), mod);
      for (const alias of mod.config.aliases || mod.config.alias || []) {
        this.commands.set(String(alias).toLowerCase(), mod);
      }
      mod.__file = file;
    }
    for (const { file, mod } of events.loaded) {
      this.eventCommands.set(mod.config.name.toLowerCase(), mod);
      mod.__file = file;
    }
    // onLoad hook (bot চালুর সময় একবার)
    for (const mod of new Set(this.commands.values())) {
      if (typeof mod.onLoad === "function") {
        try { await mod.onLoad(this._context(mod, null, [])); }
        catch (err) { this.loadErrors.push({ file: mod.__file, error: `onLoad: ${err.message}` }); }
      }
    }
    for (const e of this.loadErrors) {
      this.logger.warn?.(`[goatbot] ${e.file} load হয়নি: ${e.error}`);
    }
    const names = [...new Set([...this.commands.values()].map((m) => m.config.name))];
    if (names.length) this.logger.log?.(`[goatbot] ${names.length}টা GoatBot command load হয়েছে: ${names.join(", ")}`);
    return { commands: names, events: [...this.eventCommands.keys()], errors: this.loadErrors };
  }

  _getLang(mod) {
    const lang = process.env.GOAT_LANG || "en";
    return (key, ...params) => {
      let text = mod.langs?.[lang]?.[key] ?? mod.langs?.en?.[key] ?? mod.langs?.vi?.[key] ?? key;
      params.forEach((p, i) => { text = String(text).replace(new RegExp(`%${i + 1}`, "g"), p); });
      return text;
    };
  }

  _context(mod, event, args, extra = {}) {
    return {
      api: this.api,
      message: event ? makeMessage({ api: this.api, prefix: config.prefix }, event, mod) : null,
      event,
      args,
      usersData: this.usersData,
      threadsData: this.threadsData,
      globalData: this.globalData,
      dashBoardData: this.dashBoardData,
      threadModel: null, userModel: null, dashBoardModel: null, globalModel: null,
      getLang: this._getLang(mod),
      role: extra.role ?? 0,
      prefix: config.prefix,
      commandName: mod.config.name,
      envCommands: this.envCommands[mod.config.name] || {},
      envEvents: this.envEvents[mod.config.name] || {},
      envGlobal: this.envGlobal,
      ...extra,
    };
  }

  // Baileys msg -> GoatBot event object
  toEvent(msg) {
    const chatJid = msg.key.remoteJid;
    const senderJid = getSender(msg);
    const senderID = jidNumber(senderJid);
    if (msg.pushName) this.names.set(senderID, msg.pushName);
    const quoted = getQuoted(msg);
    const mentions = {};
    for (const jid of getMentioned(msg)) mentions[jidNumber(jid)] = this.names.get(jidNumber(jid)) || jidNumber(jid);
    const m = msg.message || {};
    const attachments = [];
    for (const [key, type] of [["imageMessage", "photo"], ["videoMessage", "video"],
      ["audioMessage", "audio"], ["documentMessage", "file"], ["stickerMessage", "sticker"]]) {
      if (m[key]) attachments.push({ type, ID: msg.key.id, filename: m[key].fileName || null,
        url: null /* WhatsApp media URL সরাসরি পাওয়া যায় না, download লাগে */ });
    }
    this.keyStore.set(msg.key.id, msg.key);
    if (this.keyStore.size > 500) this.keyStore.delete(this.keyStore.keys().next().value);
    return {
      type: quoted ? "message_reply" : "message",
      threadID: chatJid,
      messageID: msg.key.id,
      senderID,
      body: getText(msg),
      mentions,
      attachments,
      isGroup: isGroup(chatJid),
      messageReply: quoted
        ? {
            messageID: quoted.stanzaId,
            senderID: jidNumber(quoted.participant),
            body: quoted.message?.conversation || quoted.message?.extendedTextMessage?.text || "",
            attachments: [],
          }
        : null,
      participantIDs: [],
      timestamp: Number(msg.messageTimestamp || 0) * 1000,
      _wa: msg,
    };
  }

  async _roleOf(event) {
    if (isOwner(event.senderID)) return 2;
    if (event.isGroup && this._sock) {
      try {
        const meta = await this._sock.groupMetadata(event.threadID);
        const me = (meta.participants || []).find((p) => jidNumber(p.id) === event.senderID);
        if (me?.admin === "admin" || me?.admin === "superadmin") return 1;
      } catch {}
    }
    return 0;
  }

  // return true হলে message-টা GoatBot command হিসেবে handle হয়েছে
  async handleMessage(msg) {
    const event = this.toEvent(msg);
    if (!event.threadID || event.threadID === "status@broadcast") return false;
    const role = await this._roleOf(event);
    const parsed = parseCommand(event.body, config.prefix);
    const args = parsed?.args || event.body.split(/\s+/).filter(Boolean);

    // onReply: bot-এর registered message-এ reply দিলে
    const replyTo = event.messageReply?.messageID;
    if (replyTo && this.onReply.has(String(replyTo))) {
      const Reply = this.onReply.get(String(replyTo));
      const mod = this.commands.get(String(Reply.commandName || "").toLowerCase());
      if (mod?.onReply) {
        await mod.onReply(this._context(mod, event, args, { role, Reply }));
        return true;
      }
    }

    // onChat / onFirstChat: prefix ছাড়াই সব message-এ
    const first = !this.seenThreads.has(event.threadID);
    this.seenThreads.add(event.threadID);
    for (const mod of new Set(this.commands.values())) {
      try {
        if (first && typeof mod.onFirstChat === "function") {
          await mod.onFirstChat(this._context(mod, event, args, { role }));
        }
        if (typeof mod.onChat === "function") {
          await mod.onChat(this._context(mod, event, args, { role }));
        }
      } catch (err) {
        this.logger.warn?.(`[goatbot] ${mod.config.name}.onChat error: ${err.message}`);
      }
    }

    if (!parsed) return false;
    const mod = this.commands.get(parsed.name);
    if (!mod) return false;

    if (config.configCommands?.commandBanned?.[mod.config.name]) return true;
    if (this.antiban) {
      const gate = this.antiban.checkCommand({
        sender: event.senderID, chatJid: event.threadID,
        commandName: mod.config.name, isOwner: role >= 2,
      });
      if (!gate.ok) return true; // anti-ban: চুপ করে drop
    }
    const needRole = typeof mod.config.role === "number" ? mod.config.role : 0;
    if (role < needRole) {
      await this.api.sendMessage("❌ এই command ব্যবহারের permission তোমার নাই।", event.threadID, event.messageID);
      return true;
    }
    const countDown = mod.config.countDown ?? mod.config.cooldowns ?? mod.config.cooldown ?? 0;
    if (countDown > 0) {
      const key = `${mod.config.name}:${event.senderID}`;
      const last = this.cooldowns.get(key) || 0;
      const wait = last + countDown * 1000 - Date.now();
      if (wait > 0) {
        await this.api.sendMessage(`⏳ ${(wait / 1000).toFixed(0)}s পর আবার try করো।`, event.threadID, event.messageID);
        return true;
      }
      this.cooldowns.set(key, Date.now());
    }
    await mod.onStart(this._context(mod, event, parsed.args, { role }));
    return true;
  }

  // group-participants.update -> GoatBot event (log:subscribe / log:unsubscribe)
  async handleGroupParticipants(update) {
    const { id: groupJid, participants, action, author } = update;
    const logMessageType = action === "add" ? "log:subscribe" : action === "remove" ? "log:unsubscribe" : null;
    if (!logMessageType) return;
    let participantIDs = [];
    if (this._sock) {
      try {
        const meta = await this._sock.groupMetadata(groupJid);
        participantIDs = (meta.participants || []).map((p) => jidNumber(p.id));
      } catch {}
    }
    const event = {
      type: "event",
      threadID: groupJid,
      messageID: "",
      senderID: jidNumber(author || ""),
      author: jidNumber(author || ""),
      body: "",
      mentions: {},
      attachments: [],
      isGroup: true,
      logMessageType,
      logMessageData: {
        addedParticipants: (participants || []).map((jid) => ({
          userFbId: jidNumber(jid),
          fullName: this.names.get(jidNumber(jid)) || jidNumber(jid),
        })),
        leftParticipantFbId: jidNumber(participants?.[0] || ""),
      },
      participantIDs,
    };
    const mods = [
      ...this.eventCommands.values(),
      ...[...new Set(this.commands.values())].filter((m) => typeof m.onEvent === "function"),
    ];
    for (const mod of mods) {
      const fn = mod === undefined ? null : (this.eventCommands.has(mod.config.name.toLowerCase()) ? mod.onStart : mod.onEvent);
      if (typeof fn !== "function") continue;
      try { await fn(this._context(mod, event, [])); }
      catch (err) { this.logger.warn?.(`[goatbot] ${mod.config.name} event error: ${err.message}`); }
    }
  }

  // messages.reaction -> onReaction
  async handleReaction(reaction) {
    // Baileys: { key: {id, remoteJid, participant}, reaction: {text, key} }
    const targetID = reaction?.reaction?.key?.id || reaction?.key?.id;
    const emoji = reaction?.reaction?.text || "";
    const senderID = jidNumber(reaction?.key?.participant || reaction?.key?.remoteJid || "");
    const event = {
      type: "message_reaction",
      threadID: reaction?.key?.remoteJid || "",
      messageID: targetID,
      senderID,
      userID: senderID,
      reaction: emoji,
      body: "",
      mentions: {},
      attachments: [],
      isGroup: isGroup(reaction?.key?.remoteJid || ""),
    };
    const registered = this.onReaction.get(String(targetID));
    const mods = registered
      ? [this.commands.get(String(registered.commandName || "").toLowerCase())].filter(Boolean)
      : [...new Set(this.commands.values())].filter((m) => typeof m.onReaction === "function");
    for (const mod of mods) {
      try {
        await mod.onReaction(this._context(mod, event, [], { Reaction: registered || {}, Reply: registered || {} }));
      } catch (err) {
        this.logger.warn?.(`[goatbot] ${mod.config.name}.onReaction error: ${err.message}`);
      }
    }
  }
}
