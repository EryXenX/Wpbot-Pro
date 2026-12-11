import { config, isOwner } from "../func/config.js";
import { getText, getSender, isGroup, parseCommand, hasLink, jidNumber, commandSuggestions, sendQuotedSafe, deleteKeyFor, isOwnJid } from "../func/utils.js";
import { getLang, getLangFor, formatTime } from "../func/lang.js";
import { shouldLog } from "../func/goat-utils.js";
import { makeWelcomeCard, fetchAvatarBuffer } from "../func/welcome-card.js";

const countDowns = new Map();
const aliveInFlight = new Set();

function isSelfActor(sock, jid) {
  const bot = jidNumber(sock?.user?.id || "");
  return !!bot && !!jid && jidNumber(jid) === bot;
}

export async function groupAdmins(sock, groupJid) {
  const meta = sock.__groupCache ? await sock.__groupCache.fetch(sock, groupJid)
    : await sock.groupMetadata(groupJid);
  const admins = new Set();
  for (const p of meta.participants || []) {
    if (p.admin === "admin" || p.admin === "superadmin") admins.add(p.id);
  }
  return { meta, admins };
}

export async function handleMessage({ sock, msg, commands, store, startedAt, logger, goat, antiban }) {
  const chatJid = msg.key.remoteJid;
  if (!chatJid || chatJid === "status@broadcast") return;

  const sender = getSender(msg);
  const text = getText(msg);
  const owner = isOwner(sender) || !!msg.key.fromMe;

  const prefixWord = text.trim().toLowerCase() === "prefix";
  if (msg.key.fromMe && goat?.sentIds?.has(String(msg.key.id))) return;
  if (msg.key.fromMe && !config.selfListen) return;
  const group = isGroup(chatJid);

  const threadRec = goat?.store?.data?.threads?.[chatJid] || null;
  const userRec = goat?.store?.data?.users?.[jidNumber(sender)] || null;
  const prefix = threadRec?.data?.prefix || config.prefix;
  const langCode = threadRec?.data?.lang || config.language;
  const hideNoti = (threadRec?.settings?.hideNotiMessage && typeof threadRec.settings.hideNotiMessage === "object")
    ? threadRec.settings.hideNotiMessage : (config.hideNotiMessage || {});
  const L = (key, ...a) => getLangFor(langCode, key, ...a);
  antiban?.noteIncoming(chatJid);

  if ((config.autoseen?.enable === true || config.optionsWa?.autoMarkRead === true) && !msg.key.fromMe && sock.readMessages)
    sock.readMessages([msg.key]).catch(() => {});
  if (shouldLog(config.logEvents, "message"))
    logger?.info?.({ chat: chatJid, sender, group }, "Message received");

  const reply = (content) => {
    const payload = typeof content === "string" ? { text: content } : content;
    const sendFn = async () => {
      const sentMsg = await sendQuotedSafe(sock, chatJid, payload, msg);
      if (sentMsg?.key?.id) {
        goat?.sentIds?.add(String(sentMsg.key.id));
        goat?.keyStore?.set(String(sentMsg.key.id), sentMsg.key);
        if (sentMsg.message) goat?.msgStore?.set(String(sentMsg.key.id), sentMsg);
      }
      return sentMsg;
    };
    if (!antiban) return sendFn();
    return antiban.send({ sock, chatJid, text: payload.text || payload.caption || "", isReply: true, exempt: owner }, sendFn);
  };

  if (!owner) {
    if (config.antiInbox && !group) return;
    if (config.whiteListMode.enable && !config.whiteListMode.whiteListIds.includes(jidNumber(sender))) return;
    if (config.whiteListModeThread.enable && !config.whiteListModeThread.whiteListThreadIds.includes(chatJid)) return;
  }

  let parsed = parseCommand(text, prefix);
  const prefixOnly = text.trim() === prefix;
  if (!parsed && config.noPrefix?.enable && owner && text && !prefixOnly) {
    const parts = text.split(/\s+/);
    const cand = parts[0].toLowerCase();
    const aliasHit = Object.entries(threadRec?.data?.aliases || {}).find(([, v]) => (v || []).includes(cand));
    if (commands.has(cand) || goat?.commands?.has(cand) || aliasHit)
      parsed = { name: aliasHit ? aliasHit[0] : cand, args: parts.slice(1), raw: text };
  }
  if (parsed && threadRec?.data?.aliases) {
    for (const [cmdName, list] of Object.entries(threadRec.data.aliases))
      if ((list || []).includes(parsed.name)) { parsed = { ...parsed, name: cmdName }; break; }
  }
  const commandAttempt = !!parsed || prefixOnly || prefixWord;
  if (commandAttempt && !owner) {

    if (userRec?.banned?.status) {
      if (!hideNoti.userBanned) await reply(L("handlerEvents.userBanned", userRec.banned.reason || "", userRec.banned.date || "", jidNumber(sender)));
      return;
    }

    if (config.adminOnly?.enable && !(config.adminOnly.ignoreCommand || []).map(String).map((x) => x.toLowerCase()).includes(parsed?.name || "")) {
      if (!hideNoti.adminOnly) await reply(L("handlerEvents.onlyAdminBot"));
      return;
    }
    if (group) {

      if (threadRec?.data?.onlyAdminBox === true && !(threadRec.data.ignoreCommanToOnlyAdminBox || []).includes(parsed?.name || "")) {
        const { admins } = await groupAdmins(sock, chatJid).catch(() => ({ admins: new Set() }));
        if (!admins.has(sender)) {
          if (!threadRec.data.hideNotiMessageOnlyAdminBox) await reply(L("handlerEvents.onlyAdminBox"));
          return;
        }
      }

      if (threadRec?.banned?.status) {
        if (!hideNoti.threadBanned) await reply(L("handlerEvents.threadBanned", threadRec.banned.reason || "", threadRec.banned.date || "", chatJid));
        return;
      }
    }
  }

  if (prefixOnly) {
    if (hideNoti.commandNotFound) return;
    if (aliveInFlight.has(chatJid)) return;
    aliveInFlight.add(chatJid);
    try { return await reply(L("handlerEvents.prefixOnly", prefix)); }
    finally { aliveInFlight.delete(chatJid); }
  }

  if (prefixWord) {
    return reply(`› Prefix: ${prefix}\n› ${prefix}help to see all commands`);
  }

  if (group && text && hasLink(text) && store.group(chatJid).antilink && !owner) {
    try {
      const { admins } = await groupAdmins(sock, chatJid);
      if (!admins.has(sender)) {
        await sock.sendMessage(chatJid, { delete: msg.key });
        await reply({ text: `⚠️ ${getLang("antilink.warn", jidNumber(sender))}`, mentions: [sender] });
        return;
      }
    } catch (err) {
      logger?.warn(`Anti-link failed (bot not admin?): ${err}`);
    }
  }

  const nativeOverride = parsed ? commands.get(parsed.name)?.config?.nativeOverride : false;
  if (nativeOverride && goat) {
    if (!goat.store?.data?.users?.[jidNumber(sender)])
      await goat.usersData?.create(jidNumber(sender)).catch(() => {});
    if (!goat.store?.data?.threads?.[chatJid])
      await goat.threadsData?.create(chatJid).catch(() => {});
  }

  if (goat && !nativeOverride) {
    try {
      if (await goat.handleMessage(msg)) return;
    } catch (err) {
      logger?.error(`Script command failed: ${err}`);
      await sendQuotedSafe(sock, chatJid, { text: `❌ ${err.message}` }, msg).catch(() => {});
      return;
    }
  }

  if (!parsed) return;
  const cmd = commands.get(parsed.name);
  if (!cmd) {
    if (!hideNoti.commandNotFound) {
      const all = new Set([...commands.keys(), ...(goat?.commands?.keys() || [])]);
      const top = commandSuggestions(parsed.name, all, prefix);
      await reply(L("handlerEvents.commandNotFoundSuggestion", top.join("\n"), prefix));
    }
    return;
  }

  if (config.configCommands?.commandBanned?.[cmd.config.name]) return;

  if (antiban) {
    const gate = antiban.checkCommand({ sender, chatJid, commandName: cmd.config.name, isOwner: owner });
    if (!gate.ok) {
      logger?.info?.(`Anti-ban gate blocked ${cmd.config.name}: ${gate.reason}`);
      return;
    }
  }

  const countDownSec = cmd.config.countDown ?? 1;
  if (countDownSec > 0 && !owner) {
    const key = `${cmd.config.name}:${jidNumber(sender)}`;
    const last = countDowns.get(key) || 0;
    const waitMs = last + countDownSec * 1000 - Date.now();
    if (waitMs > 0) return reply(L("handlerEvents.waitingForCommand", (waitMs / 1000).toString().slice(0, 3)));
  }

  try {
    if (cmd.config.groupOnly && !group) {
      return reply("❌ This command only works in groups.");
    }
    const role = (group ? threadRec?.data?.setRole?.[cmd.config.name] : undefined) ?? cmd.config.role ?? 0;
    if (role === 2 && !owner) {
      if (!hideNoti.needRoleToUseCmd) return reply(L("handlerEvents.onlyAdminBot2", cmd.config.name));
      return;
    }
    if (role === 1 && group && !owner) {
      const { admins } = await groupAdmins(sock, chatJid);
      if (!admins.has(sender)) {
        if (!hideNoti.needRoleToUseCmd) return reply(L("handlerEvents.onlyAdmin", cmd.config.name));
        return;
      }
    }

    await cmd.run({
      sock,
      msg,
      chatJid,
      sender,
      args: parsed.args,
      text,
      commands,
      store,
      config,
      startedAt,
      reply,
      getLang,
      isOwner: owner,
      goat,
    });
    countDowns.set(`${cmd.config.name}:${jidNumber(sender)}`, Date.now());

    goat?.globalData?.get("analytics", "data", {}).then(async (a) => {
      a[cmd.config.name] = (a[cmd.config.name] || 0) + 1;
      await goat.globalData.set("analytics", a, "data");
    }).catch(() => {});
  } catch (err) {
    logger?.error(`Command ${parsed.name} failed: ${err}`);
    const stack = err.stack ? err.stack.split("\n").slice(0, 5).join("\n") : JSON.stringify(err, null, 2);
    await sendQuotedSafe(sock, chatJid, { text: L("handlerEvents.errorOccurred", formatTime(), cmd.config.name, stack) }, msg).catch(() => {});
  }
}

export async function handleGroupParticipants({ sock, update, store, logger, goat, antiban }) {
  const { id: groupJid, participants, action, author } = update;

  if (config.selfListenEvent === false && isSelfActor(sock, author)) return;
  if (shouldLog(config.logEvents, "event"))
    logger?.info?.({ group: groupJid, action, participants }, "Group participants update");
  if (goat) await goat.handleGroupParticipants(update).catch((err) =>
    logger?.warn(`Script event failed: ${err}`));
  const botNumber = jidNumber(sock.user?.id || "");
  const threadRec = goat?.store?.data?.threads?.[groupJid] || null;
  const meta = await (sock.__groupCache ? sock.__groupCache.fetch(sock, groupJid) : sock.groupMetadata?.(groupJid)).catch(() => null);
  const groupName = meta?.subject || threadRec?.threadName || "group";

  if (threadRec && meta) {
    threadRec.threadName = groupName;
    threadRec.adminIDs = (meta.participants || []).filter((x) => x.admin).map((x) => jidNumber(x.id));
    threadRec.participantIDs = (meta.participants || []).map((x) => jidNumber(x.id));
    goat.store.save();
  }
  const send = async (jid, payload) => {
    const sendFn = () => sock.sendMessage(jid, payload);
    if (antiban) return antiban.send({ sock, chatJid: jid, text: payload.text || payload.caption || "", isReply: true }, sendFn);
    return sendFn();
  };
  for (const jid of participants || []) {
    const num = jidNumber(jid);

    if (config.events?.logsbot !== false && botNumber && num === botNumber && (action === "add" || action === "remove")) {
      for (const admin of config.adminBot || []) {
        await send(`${admin}@s.whatsapp.net`, { text:
          `🤖 Bot ${action === "add" ? "added to" : "removed from"} group\n━━━━━━━━━━━━━━━━━\n› Group : ${groupName}\n› ID    : ${groupJid}\n› By    : ${jidNumber(author || "")}\n› Time  : ${formatTime()}` }).catch(() => {});
      }
      if (action === "add" && store.group(groupJid).welcome)
        await send(groupJid, { text: `𝗛𝗲𝘆! I'm alive\n━━━━━━━━━━━━━━━━━\n› ${config.prefix}help to see all commands` }).catch(() => {});
      continue;
    }
    if (action === "add") {

      const warns = threadRec?.data?.warns?.[num] ?? threadRec?.data?.warn?.[num] ?? 0;
      const warnCount = Array.isArray(warns) ? warns.length : Number(warns) || 0;
      if (config.events?.checkwarn !== false && warnCount >= 3) {
        if (antiban?.checkGroupOp?.().ok !== false) await sock.groupParticipantsUpdate?.(groupJid, [jid], "remove").catch(() => {});
        await send(groupJid, { text: `⦸ @${num} banned — ${warnCount} warnings`, mentions: [jid] }).catch(() => {});
        continue;
      }
      if (!store.group(groupJid).welcome) continue;
      if (threadRec?.settings?.sendWelcomeMessage === false) continue;
      const custom = threadRec?.data?.welcomeMessage;
      const text = custom
        ? String(custom)
            .replaceAll("{userName}", num).replaceAll("{userTag}", `@${num}`)
            .replaceAll("{threadName}", groupName)
            .replaceAll("{memberCount}", String(meta?.participants?.length || ""))
            .replaceAll("{inviterName}", jidNumber(author || ""))
        : `👋 ${getLang("welcome.message", num, groupName)}\nTo see all commands, type: ${config.prefix}menu`;

      let sent = false;
      if (config.events?.welcomeCard?.enable) {
        try {
          const avatarBuffer = await fetchAvatarBuffer(sock, jid);
          const image = await makeWelcomeCard({
            userName: `@${num}`, groupName,
            memberCount: meta?.participants?.length || "", avatarBuffer,
          });
          await send(groupJid, { image, caption: text, mentions: [jid] });
          sent = true;
        } catch (err) {
          logger?.warn(`Welcome card failed, text fallback: ${err}`);
        }
      }
      if (!sent) await send(groupJid, { text, mentions: [jid] }).catch(() => {});
    } else if (action === "remove") {

      if (config.events?.antileave !== false && author && jidNumber(author) === num) {
        if (antiban?.checkGroupOp?.().ok !== false) await sock.groupParticipantsUpdate?.(groupJid, [jid], "add").catch(() => {});
        await send(groupJid, { text: `😏 @${num}, no escaping — added you back!`, mentions: [jid] }).catch(() => {});
        continue;
      }
      if (!store.group(groupJid).welcome) continue;
      await send(groupJid, { text: `👋 ${getLang("goodbye.message", num)}`, mentions: [jid] }).catch(() => {});
    }
  }
}

export async function handleReaction({ sock, reaction, goat, logger }) {
  if (config.selfListenEvent === false &&
      (reaction?.key?.fromMe || isSelfActor(sock, reaction?.key?.participant))) return;
  if (shouldLog(config.logEvents, "message_reaction"))
    logger?.info?.(`Reaction received: ${reaction?.reaction?.text || ""}`);
  const ru = config.reactUnsend;
  const emoji = String(reaction?.reaction?.text || "").replace(/\uFE0F/g, "");
  const key = reaction?.key;
  const emojis = (ru?.emojis || []).map((e) => String(e).replace(/\uFE0F/g, ""));
  if (ru?.enable && emoji && key?.remoteJid && emojis.includes(emoji)) {
    const reactors = [key.participantAlt, key.participant, key.remoteJidAlt, key.remoteJid];
    const noAdminsConfigured = !(config.adminBot || []).length;
    const allowed = key.fromMe || noAdminsConfigured || reactors.some((r) => isOwner(r) || isOwnJid(sock, r));
    const target = reaction.reaction.key;
    const ownTarget = target?.id && (target.fromMe || isOwnJid(sock, target.participant) ||
      goat?.sentIds?.has(String(target.id)) || goat?.keyStore?.get(String(target.id))?.fromMe ||
      goat?.msgStore?.get(String(target.id))?.key?.fromMe);
    if (ru.onlyAdmin && !allowed) {
      logger?.info?.("React-unsend blocked: reactor is not adminBot/owner");
    } else if (!ownTarget) {
      logger?.info?.("React-unsend blocked: target is not a bot message");
    } else {
      const deleteKey = deleteKeyFor(sock, key.remoteJid, target.id, target);
      try {
        await sock.sendMessage(key.remoteJid, { delete: deleteKey });
        goat?.sentIds?.delete(String(target.id));
        goat?.keyStore?.delete(String(target.id));
        goat?.msgStore?.delete(String(target.id));
        logger?.info?.("React-unsend: bot message deleted");
        return;
      } catch (err) {
        logger?.warn(`React-unsend failed: ${err}`);
      }
    }
  }
  if (goat) await goat.handleReaction(reaction).catch((err) =>
    logger?.error(`Script onReaction failed: ${err}`));
}

export async function handleGroupUpdate({ sock, updates, goat, logger }) {
  for (const u of updates || []) {
    const logMessageType = u.subject != null ? "log:thread-name"
      : u.desc != null ? "log:thread-description" : "log:thread-admins";
    if (goat) await goat.handleGroupUpdate?.({ ...u, logMessageType }).catch((err) =>
      logger?.warn(`Script group update failed: ${err}`));
  }
}
