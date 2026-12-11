// GoatBot-Pro compatibility layer — dropping GoatBot files into scripts/cmds + scripts/events
// as-is will run them on WhatsApp (those that don't use Facebook-only
// APIs). Hooks: onStart / onChat / onEvent / onReply /
// onReaction / onLoad / onFirstChat। Context: api, message, event, args,
// usersData, threadsData, globalData, dashBoardData, getLang, role, prefix,
// commandName, envCommands, envEvents, envGlobal।

import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, isOwner } from "../../config.js";
import { getText, getSender, getQuoted, getMentioned, isGroup, jidNumber, parseCommand, extractAttachments } from "../../func/utils.js";
import { GoatDataStore, makeDataLayers } from "./data.js";
import { makeApi, makeMessage } from "./api.js";
import { loadGoatDir } from "./loader.js";
import { getLangFor, formatTime } from "../../func/lang.js";
import * as goatUtils from "../../func/goat-utils.js";

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export class GoatBotCompat {
  constructor({ sock = null, dataDir = config.dataDir, cmdsDir, eventsDir, logger = console, backend = null, antiban = null, groupCache = null, messageCache = null, ignoreCmds, ignoreEvents } = {}) {
    this.ignoreCmds = goatUtils.parseIgnoreList(ignoreCmds ?? config.autoLoadScripts?.ignoreCmds);
    this.ignoreEvents = goatUtils.parseIgnoreList(ignoreEvents ?? config.autoLoadScripts?.ignoreEvents);
    this.antiban = antiban;
    this.groupCache = groupCache;
    this.messageCache = messageCache;
    this._sock = sock;
    this.logger = logger;
    this.cmdsDir = cmdsDir || path.join(rootDir, "scripts", "cmds");
    this.eventsDir = eventsDir || path.join(rootDir, "scripts", "events");
    this.commands = new Map(); // name/alias -> mod (global.GoatBot.commands)
    this.eventCommands = new Map();
    this.onReply = new Map(); // messageID -> { commandName, author, ... }
    this.onReaction = new Map();
    this.loadErrors = [];
    this.keyStore = new Map(); // messageID -> Baileys key (for reaction/unsend/edit)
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
        const meta = this.groupCache ? await this.groupCache.fetch(this._sock, jid) : await this._sock.groupMetadata(jid);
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
      antiban: this.antiban,
      groupCache: this.groupCache,
      messageCache: this.messageCache,
      sock: () => this._sock,
      keyStore: this.keyStore,
      nameOf: (id) => this.names.get(jidNumber(id)) || String(id),
      botNumber: () => jidNumber(this._sock?.user?.id || ""),
    });
    this._installGlobals();
  }

  setSock(sock) {
    this._sock = sock;
    if (global.GoatBot) global.GoatBot.botID = jidNumber(sock?.user?.id || "");
  }

  _installGlobals() {
    // GoatBot command files assume global.GoatBot / global.utils / global.db
    global.GoatBot = {
      commands: this.commands,
      eventCommands: this.eventCommands,
      onReply: this.onReply,
      onReaction: this.onReaction,
      config: {
        ...(config.raw || {}),
        prefix: config.prefix,
        nickNameBot: config.botName,
        adminBot: config.ownerNumbers,
        adminOnly: config.adminOnly,
        language: process.env.GOAT_LANG || config.language || "en",
      },
      configCommands: config.configCommands || { commandBanned: {}, envGlobal: {}, envCommands: {}, envEvents: {} },
      aliases: new Map(),
      onEvent: [],
      fcaApi: this.api,
      botID: "",
      reLoginBot: () => { throw new Error("reLoginBot is Facebook-specific — not on WhatsApp"); },
      // legacy Threads/Users (old commands like allbox): getData/setData/delData
      Threads: {
        getData: (id) => this.threadsData.get(id),
        setData: (id, data) => this.threadsData.set(id, data),
        delData: (id) => this.threadsData.delete(id),
      },
      Users: {
        getData: (id) => this.usersData.get(id),
        setData: (id, data) => this.usersData.set(id, data),
        delData: (id) => this.usersData.delete(id),
      },
    };
    global.language = { current: process.env.GOAT_LANG || config.language || "en" };
    global.utils = {
      ...goatUtils,
      getTime: (format) => goatUtils.getTime(format, config.timeZone),
      getPrefix: () => config.prefix,
      log: goatUtils.makeLog(this.logger),
      // Downloads WhatsApp media attachment (_wa raw message) via Baileys and
      // returns buffer; for url ones, the generic stream version
      getStreamsFromAttachment: async (attachments) => {
        const out = [];
        for (const att of attachments || []) {
          if (att?._wa) {
            const { downloadMediaMessage } = await import("@whiskeysockets/baileys");
            out.push(await downloadMediaMessage(att._wa, "buffer", {},
              { logger: this.logger, reuploadRequest: this._sock?.updateMediaMessage }));
          } else {
            out.push(...await goatUtils.getStreamsFromAttachment([att]));
          }
        }
        return out;
      },
      drive: { getFile: () => { throw new Error("global.utils.drive (Google Drive) not available in WhatsApp bot"); } },
    };
    global.db = {
      usersData: this.usersData,
      threadsData: this.threadsData,
      globalData: this.globalData,
      dashBoardData: this.dashBoardData,
      userModel: this.userModel,
      threadModel: this.threadModel,
      globalModel: this.globalModel,
      dashBoardModel: this.dashBoardModel,
    };
    // global.db.allUserData/allThreadData/allGlobalData/allDashBoardData:
    // live array view (badwords/busy .find on it); assigning replaces the collection
    // (behavior of jsontomongodb/jsontosqlite migration commands)
    for (const [prop, coll, idKey] of [
      ["allUserData", "users", "userID"], ["allThreadData", "threads", "threadID"],
      ["allGlobalData", "global", "key"], ["allDashBoardData", "dashboard", "userID"],
    ]) {
      Object.defineProperty(global.db, prop, {
        enumerable: true,
        get: () => Object.values(this.store.data[coll]),
        set: (arr) => {
          this.store.data[coll] = {};
          for (const rec of arr || []) {
            const id = rec?.[idKey] ?? rec?.email;
            if (id != null) this.store.data[coll][String(id)] = rec;
          }
          this.store.save();
        },
      });
    }
    // global.data.threadBanned/userBanned Map — set/delete also syncs with the record's
    // banned.status, so the handler gate actually works
    const bannedMap = (coll, layer) => {
      const map = new Map();
      for (const [id, rec] of Object.entries(this.store.data[coll])) {
        if (rec?.banned?.status) map.set(id, { dateAdded: rec.banned.date || "", reason: rec.banned.reason || "" });
      }
      const rawSet = map.set.bind(map), rawDelete = map.delete.bind(map);
      map.set = (id, v) => {
        layer.set(id, { banned: { status: true, reason: v?.reason || "", date: v?.dateAdded || v?.date || "" } }).catch(() => {});
        return rawSet(String(id), v);
      };
      map.delete = (id) => {
        layer.set(id, { banned: { status: false, reason: "", date: "" } }).catch(() => {});
        return rawDelete(String(id));
      };
      return map;
    };
    global.data = {
      threadBanned: bannedMap("threads", this.threadsData),
      userBanned: bannedMap("users", this.usersData),
    };
    global.client = {
      dirConfig: path.join(rootDir, "config.json"),
      dirConfigCommands: path.join(rootDir, "configCommands.json"),
      countDown: {},
      busyList: [],
    };
  }

  async load() {
    // so deleted/ignored commands don't linger on reload
    this.commands.clear();
    this.eventCommands.clear();
    const cmds = await loadGoatDir(this.cmdsDir, { ignore: this.ignoreCmds });
    const events = await loadGoatDir(this.eventsDir, { ignore: this.ignoreEvents });
    this.loadErrors = [...cmds.errors, ...events.errors];
    for (const { file, mod } of cmds.loaded) {
      if (this.ignoreCmds.has(mod.config.name.toLowerCase())) continue;
      this.commands.set(mod.config.name.toLowerCase(), mod);
      for (const alias of mod.config.aliases || mod.config.alias || []) {
        this.commands.set(String(alias).toLowerCase(), mod);
        global.GoatBot.aliases?.set(String(alias).toLowerCase(), mod.config.name.toLowerCase());
      }
      mod.__file = file;
    }
    for (const { file, mod } of events.loaded) {
      if (this.ignoreEvents.has(mod.config.name.toLowerCase())) continue;
      this.eventCommands.set(mod.config.name.toLowerCase(), mod);
      mod.__file = file;
    }
    // onLoad hook (once at bot startup)
    for (const mod of new Set(this.commands.values())) {
      if (typeof mod.onLoad === "function") {
        try { await mod.onLoad(this._context(mod, null, [])); }
        catch (err) { this.loadErrors.push({ file: mod.__file, error: `onLoad: ${err.message}` }); }
      }
    }
    for (const e of this.loadErrors) {
      this.logger.warn?.(`[goatbot] ${e.file} failed to load: ${e.error}`);
    }
    const names = [...new Set([...this.commands.values()].map((m) => m.config.name))];
    if (names.length) this.logger.log?.(`[goatbot] ${names.length} GoatBot commands loaded: ${names.join(", ")}`);
    return { commands: names, events: [...this.eventCommands.keys()], errors: this.loadErrors };
  }

  _getLang(mod, langCode) {
    const lang = langCode || process.env.GOAT_LANG || config.language || "en";
    return (key, ...params) => {
      let text = mod.langs?.[lang]?.[key] ?? mod.langs?.en?.[key] ?? mod.langs?.vi?.[key] ?? "";
      text = String(text)
        .replace(/\{(?:p|prefix)\}/g, config.prefix)
        .replace(/\{(?:n|name)\}/g, mod.config.name)
        .replace(/\{pn\}/g, `${config.prefix}${mod.config.name}`);
      params.forEach((p, i) => { text = String(text).replace(new RegExp(`%${i + 1}`, "g"), p); });
      const type = mod.config.countDown ? "command" : "command event";
      return text || `❌ Can't find text on language "${lang}" for ${type} "${mod.config.name}" with key "${key}"`;
    };
  }

  // GoatBot getRoleConfig: role number or {onStart,onChat,onReply,onReaction}, thread setRole override
  _roleConfig(mod, event) {
    let rc;
    if (typeof mod.config.role === "number") rc = { onStart: mod.config.role };
    else if (mod.config.role && typeof mod.config.role === "object") rc = { onStart: 0, ...mod.config.role };
    else rc = { onStart: 0 };
    const threadRec = this.store.data.threads[event.threadID];
    if (event.isGroup && threadRec?.data?.setRole?.[mod.config.name] != null)
      rc.onStart = threadRec.data.setRole[mod.config.name];
    for (const k of ["onChat", "onStart", "onReaction", "onReply"])
      if (rc[k] == null) rc[k] = rc.onStart;
    return rc;
  }

  _hideNoti(event) {
    const t = this.store.data.threads[event.threadID];
    return (t?.settings?.hideNotiMessage && typeof t.settings.hideNotiMessage === "object")
      ? t.settings.hideNotiMessage : (config.hideNotiMessage || {});
  }
  _langCode(event) {
    return this.store.data.threads[event.threadID]?.data?.lang || config.language || "en";
  }
  _L(event, key, ...a) { return getLangFor(this._langCode(event), key, ...a); }
  _errText(event, key, name, err) {
    const stack = err?.stack ? err.stack.split("\n").slice(0, 5).join("\n") : JSON.stringify(err, null, 2);
    return this._L(event, key, formatTime(), name, stack);
  }

  // GoatBot isBannedOrOnlyAdmin — true means block (with reply)
  async _gate(event, commandName, role) {
    if (role >= 2) return false;
    const hide = this._hideNoti(event);
    const userRec = this.store.data.users[event.senderID];
    const threadRec = this.store.data.threads[event.threadID];
    if (userRec?.banned?.status) {
      if (!hide.userBanned) await this.api.sendMessage(this._L(event, "handlerEvents.userBanned", userRec.banned.reason || "", userRec.banned.date || "", event.senderID), event.threadID, event.messageID);
      return true;
    }
    if (config.adminOnly?.enable && !(config.adminOnly.ignoreCommand || []).includes(commandName)) {
      if (!hide.adminOnly) await this.api.sendMessage(this._L(event, "handlerEvents.onlyAdminBot"), event.threadID, event.messageID);
      return true;
    }
    if (event.isGroup) {
      if (threadRec?.data?.onlyAdminBox === true && role < 1 &&
          !(threadRec.data.ignoreCommanToOnlyAdminBox || []).includes(commandName)) {
        if (!threadRec.data.hideNotiMessageOnlyAdminBox)
          await this.api.sendMessage(this._L(event, "handlerEvents.onlyAdminBox"), event.threadID, event.messageID);
        return true;
      }
      if (threadRec?.banned?.status) {
        if (!hide.threadBanned) await this.api.sendMessage(this._L(event, "handlerEvents.threadBanned", threadRec.banned.reason || "", threadRec.banned.date || "", event.threadID), event.threadID, event.messageID);
        return true;
      }
    }
    return false;
  }

  _context(mod, event, args, extra = {}) {
    return {
      api: this.api,
      message: event ? makeMessage({ api: this.api, prefix: config.prefix,
        syntaxText: this._L(event, "handlerEvents.commandSyntaxError", config.prefix, mod.config.name) }, event, mod) : null,
      removeCommandNameFromBody: (body_, prefix_, name_) => {
        const b = body_ ?? event?.body ?? "", px = prefix_ ?? config.prefix, nm = name_ ?? mod.config.name;
        return String(b).replace(new RegExp(`^${px.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+|)${nm}`, "i"), "").trim();
      },
      event,
      args,
      usersData: this.usersData,
      threadsData: this.threadsData,
      globalData: this.globalData,
      dashBoardData: this.dashBoardData,
      threadModel: this.threadModel, userModel: this.userModel,
      dashBoardModel: this.dashBoardModel, globalModel: this.globalModel,
      getLang: this._getLang(mod, event ? this._langCode(event) : undefined),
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
    const attachments = extractAttachments(msg.message, { id: msg.key.id, waMessage: msg });
    // quoted message attachment: synthetic raw message built and kept in _wa,
    // so getStreamsFromAttachment can download quoted media too
    const quotedWa = quoted
      ? {
          key: {
            remoteJid: chatJid,
            id: quoted.stanzaId,
            participant: quoted.participant || undefined,
            fromMe: !!quoted.participant &&
              jidNumber(quoted.participant) === jidNumber(this._sock?.user?.id || ""),
          },
          message: quoted.message,
        }
      : null;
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
            body: getText(quotedWa),
            attachments: extractAttachments(quoted.message, { id: quoted.stanzaId, waMessage: quotedWa }),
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

  // returns true if the message was handled as a GoatBot command
  async handleMessage(msg) {
    const event = this.toEvent(msg);
    if (!event.threadID || event.threadID === "status@broadcast") return false;
    // handlerCheckData: user/thread record created on first message
    if (!this.store.data.users[event.senderID]) await this.usersData.create(event.senderID).catch(() => {});
    if (!this.store.data.threads[event.threadID]) await this.threadsData.create(event.threadID).catch(() => {});
    const role = await this._roleOf(event);
    const threadPrefix = this.store.data.threads[event.threadID]?.data?.prefix || config.prefix;
    const parsed = parseCommand(event.body, threadPrefix);
    const args = parsed?.args || event.body.split(/\s+/).filter(Boolean);
    const hide = this._hideNoti(event);

    // onAnyEvent: on all messages
    for (const mod of new Set(this.commands.values())) {
      if (typeof mod.onAnyEvent !== "function") continue;
      try {
        const handler = await mod.onAnyEvent(this._context(mod, event, args, { role }));
        if (typeof handler === "function") await handler();
      } catch (err) {
        await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred7", mod.config.name, err), event.threadID, event.messageID).catch(() => {});
      }
    }

    // onReply: when replying to a bot-registered message
    const replyTo = event.messageReply?.messageID;
    if (replyTo && this.onReply.has(String(replyTo))) {
      const Reply = this.onReply.get(String(replyTo));
      Reply.delete = () => this.onReply.delete(String(replyTo));
      if (!Reply.commandName) {
        await this.api.sendMessage(this._L(event, "handlerEvents.cannotFindCommandName"), event.threadID, event.messageID);
        return true;
      }
      const mod = this.commands.get(String(Reply.commandName).toLowerCase());
      if (!mod?.onReply) {
        await this.api.sendMessage(this._L(event, "handlerEvents.cannotFindCommand", Reply.commandName), event.threadID, event.messageID);
        return true;
      }
      const needRole = this._roleConfig(mod, event).onReply;
      if (needRole > role) {
        if (!hide.needRoleToUseCmdOnReply)
          await this.api.sendMessage(this._L(event, needRole === 1 ? "handlerEvents.onlyAdminToUseOnReply" : "handlerEvents.onlyAdminBot2ToUseOnReply", mod.config.name), event.threadID, event.messageID);
        return true;
      }
      if (await this._gate(event, mod.config.name, role)) return true;
      try { await mod.onReply(this._context(mod, event, args, { role, Reply })); }
      catch (err) { await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred3", mod.config.name, err), event.threadID, event.messageID).catch(() => {}); }
      return true;
    }

    // onChat / onFirstChat: on all messages without prefix (with role check;
    // returning a handler function triggers banned/admin gate — like GoatBot)
    const first = !this.seenThreads.has(event.threadID);
    this.seenThreads.add(event.threadID);
    for (const mod of new Set(this.commands.values())) {
      if (this._roleConfig(mod, event).onChat > role) continue;
      try {
        for (const hook of first ? ["onFirstChat", "onChat"] : ["onChat"]) {
          if (typeof mod[hook] !== "function") continue;
          const handler = await mod[hook](this._context(mod, event, args, { role, isUserCallCommand: !!parsed }));
          if (typeof handler === "function") {
            if (await this._gate(event, mod.config.name, role)) return true;
            await handler();
          }
        }
      } catch (err) {
        await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred2", mod.config.name, err), event.threadID, event.messageID).catch(() => {});
      }
    }

    if (!parsed) return false;
    // group alias (threadData.data.aliases)
    let mod = this.commands.get(parsed.name);
    if (!mod) {
      const aliases = this.store.data.threads[event.threadID]?.data?.aliases || {};
      for (const [cmdName, list] of Object.entries(aliases))
        if ((list || []).includes(parsed.name)) { mod = this.commands.get(cmdName.toLowerCase()); break; }
    }
    if (!mod) return false;

    if (config.configCommands?.commandBanned?.[mod.config.name]) return true;
    if (await this._gate(event, mod.config.name, role)) return true;
    if (this.antiban) {
      const gate = this.antiban.checkCommand({
        sender: event.senderID, chatJid: event.threadID,
        commandName: mod.config.name, isOwner: role >= 2,
      });
      if (!gate.ok) return true; // anti-ban: drop silently
    }
    const needRole = this._roleConfig(mod, event).onStart;
    if (role < needRole) {
      if (!hide.needRoleToUseCmd)
        await this.api.sendMessage(this._L(event, needRole === 1 ? "handlerEvents.onlyAdmin" : "handlerEvents.onlyAdminBot2", mod.config.name), event.threadID, event.messageID);
      return true;
    }
    const countDown = mod.config.countDown ?? mod.config.cooldowns ?? mod.config.cooldown ?? 1;
    if (countDown > 0) {
      const key = `${mod.config.name}:${event.senderID}`;
      const last = this.cooldowns.get(key) || 0;
      const wait = last + countDown * 1000 - Date.now();
      if (wait > 0) {
        await this.api.sendMessage(this._L(event, "handlerEvents.waitingForCommand", (wait / 1000).toString().slice(0, 3)), event.threadID, event.messageID);
        return true;
      }
    }
    try {
      await mod.onStart(this._context(mod, event, parsed.args, { role }));
      this.cooldowns.set(`${mod.config.name}:${event.senderID}`, Date.now());
      this.globalData.get("analytics", "data", {}).then(async (a) => {
        a[mod.config.name] = (a[mod.config.name] || 0) + 1;
        await this.globalData.set("analytics", a, "data");
      }).catch(() => {});
    } catch (err) {
      await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred", mod.config.name, err), event.threadID, event.messageID).catch(() => {});
    }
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
      try {
        const handler = await fn(this._context(mod, event, []));
        if (typeof handler === "function") await handler();
      } catch (err) {
        this.logger.warn?.(`[goatbot] ${mod.config.name} event error: ${err.message}`);
        await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred5", mod.config.name, err), event.threadID).catch(() => {});
      }
    }
  }

  // groups.update -> onEvent (log:thread-name etc.)
  async handleGroupUpdate(update) {
    const event = {
      type: "event", threadID: update.id, messageID: "", senderID: "",
      author: "", body: "", mentions: {}, attachments: [], isGroup: true,
      logMessageType: update.logMessageType,
      logMessageData: { name: update.subject || "", description: update.desc || "" },
      participantIDs: [],
    };
    const mods = [...new Set(this.commands.values())].filter((m) => typeof m.onEvent === "function");
    for (const mod of mods) {
      try {
        const handler = await mod.onEvent(this._context(mod, event, []));
        if (typeof handler === "function") await handler();
      } catch (err) {
        await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred6", mod.config.name, err), event.threadID).catch(() => {});
      }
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
    if (registered && !registered.commandName) {
      await this.api.sendMessage(this._L(event, "handlerEvents.cannotFindCommandName"), event.threadID, targetID).catch(() => {});
      return;
    }
    const mods = registered
      ? [this.commands.get(String(registered.commandName || "").toLowerCase())].filter(Boolean)
      : [...new Set(this.commands.values())].filter((m) => typeof m.onReaction === "function");
    if (registered && !mods.length) {
      await this.api.sendMessage(this._L(event, "handlerEvents.cannotFindCommand", registered.commandName), event.threadID, targetID).catch(() => {});
      return;
    }
    const role = await this._roleOf(event);
    const hide = this._hideNoti(event);
    for (const mod of mods) {
      const needRole = this._roleConfig(mod, event).onReaction;
      if (needRole > role) {
        if (!hide.needRoleToUseCmdOnReaction)
          await this.api.sendMessage(this._L(event, needRole === 1 ? "handlerEvents.onlyAdminToUseOnReaction" : "handlerEvents.onlyAdminBot2ToUseOnReaction", mod.config.name), event.threadID, targetID).catch(() => {});
        continue;
      }
      if (await this._gate(event, mod.config.name, role)) continue;
      try {
        await mod.onReaction(this._context(mod, event, [], { role, Reaction: registered || {}, Reply: registered || {} }));
      } catch (err) {
        await this.api.sendMessage(this._errText(event, "handlerEvents.errorOccurred4", mod.config.name, err), event.threadID, targetID).catch(() => {});
      }
    }
  }
}
