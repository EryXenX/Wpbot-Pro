// Message এলে এখানে আসে — GoatBot-Pro handler flow-এর WhatsApp সংস্করণ:
// antiInbox / whiteList / adminOnly gate, anti-link, GoatBot compat layer,
// তারপর native prefix command (role, countDown, aliases, commandBanned)।
// সব reply anti-ban layer দিয়ে যায় (typing + random delay + rate limit)।
// Role: 0 = সবাই, 1 = group admin, 2 = bot owner (adminBot)।

import { config, isOwner } from "../config.js";
import { getText, getSender, isGroup, parseCommand, hasLink, jidNumber, commandSuggestions } from "../func/utils.js";
import { getLang, getLangFor, formatTime } from "../func/lang.js";
import { shouldLog } from "../func/goat-utils.js";
import { makeWelcomeCard, fetchAvatarBuffer } from "../func/welcome-card.js";

// GoatBot countDown: commandName -> sender -> last run ts (সফল run-এর পর বসে)
const countDowns = new Map();

// selfListenEvent gate: event-এর author/reactor bot নিজে কিনা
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
  // selfListen: নিজের নম্বর থেকে পাঠানো command চলবে কিনা (config optionsWa.selfListen)
  // বন্ধ থাকলেও bot-এর নিজের reply যেন loop না করে — fromMe শুধু prefix command-এ ঢোকে
  if (msg.key.fromMe && (!config.selfListen || (!parseCommand(text, config.prefix) && text.trim() !== config.prefix))) return;
  const group = isGroup(chatJid);
  // GoatBot per-thread: prefix (threadData.data.prefix), lang, hideNotiMessage, setRole, aliases
  const threadRec = goat?.store?.data?.threads?.[chatJid] || null;
  const userRec = goat?.store?.data?.users?.[jidNumber(sender)] || null;
  const prefix = threadRec?.data?.prefix || config.prefix;
  const langCode = threadRec?.data?.lang || config.language;
  const hideNoti = (threadRec?.settings?.hideNotiMessage && typeof threadRec.settings.hideNotiMessage === "object")
    ? threadRec.settings.hideNotiMessage : (config.hideNotiMessage || {});
  const L = (key, ...a) => getLangFor(langCode, key, ...a);
  antiban?.noteIncoming(chatJid);
  // GoatBot autoseen/markAsRead: reply-এর আগে read receipt (fire-and-forget)
  if ((config.autoseen?.enable === true || config.optionsWa?.autoMarkRead === true) && !msg.key.fromMe && sock.readMessages)
    sock.readMessages([msg.key]).catch(() => {});
  if (shouldLog(config.logEvents, "message"))
    logger?.info?.({ chatJid, sender, group }, "message");

  const reply = (content) => {
    const payload = typeof content === "string" ? { text: content } : content;
    const sendFn = () => sock.sendMessage(chatJid, payload, { quoted: msg });
    if (!antiban) return sendFn();
    return antiban.send({ sock, chatJid, text: payload.text || payload.caption || "", isReply: true }, sendFn);
  };

  // ---- GoatBot gate-গুলো: antiInbox / whiteList / adminOnly
  if (!owner) {
    if (config.antiInbox && !group) return;
    if (config.whiteListMode.enable && !config.whiteListMode.whiteListIds.includes(jidNumber(sender))) return;
    if (config.whiteListModeThread.enable && !config.whiteListModeThread.whiteListThreadIds.includes(chatJid)) return;
  }

  // command attempt কিনা (prefix / prefix-only / noPrefix admin) — GoatBot onStart order:
  // banned/adminOnly/onlyAdminBox check সবার আগে, তারপর prefixOnly/notFound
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
  const commandAttempt = !!parsed || prefixOnly;
  if (commandAttempt && !owner) {
    // user banned
    if (userRec?.banned?.status) {
      if (!hideNoti.userBanned) await reply(L("handlerEvents.userBanned", userRec.banned.reason || "", userRec.banned.date || "", jidNumber(sender)));
      return;
    }
    // adminOnly mode
    if (config.adminOnly?.enable && !(config.adminOnly.ignoreCommand || []).map(String).map((x) => x.toLowerCase()).includes(parsed?.name || "")) {
      if (!hideNoti.adminOnly) await reply(L("handlerEvents.onlyAdminBot"));
      return;
    }
    if (group) {
      // onlyAdminBox
      if (threadRec?.data?.onlyAdminBox === true && !(threadRec.data.ignoreCommanToOnlyAdminBox || []).includes(parsed?.name || "")) {
        const { admins } = await groupAdmins(sock, chatJid).catch(() => ({ admins: new Set() }));
        if (!admins.has(sender)) {
          if (!threadRec.data.hideNotiMessageOnlyAdminBox) await reply(L("handlerEvents.onlyAdminBox"));
          return;
        }
      }
      // thread banned
      if (threadRec?.banned?.status) {
        if (!hideNoti.threadBanned) await reply(L("handlerEvents.threadBanned", threadRec.banned.reason || "", threadRec.banned.date || "", chatJid));
        return;
      }
    }
  }
  // ---- শুধু prefix দিলে GoatBot-Pro alive reply (hideNoti.commandNotFound হলে চুপ)
  if (prefixOnly) {
    if (!hideNoti.commandNotFound) return reply(L("handlerEvents.prefixOnly", prefix));
    return;
  }

  // ---- Anti-link: group-এ on থাকলে, admin/owner ছাড়া কেউ link দিলে delete + warn
  if (group && text && hasLink(text) && store.group(chatJid).antilink && !owner) {
    try {
      const { admins } = await groupAdmins(sock, chatJid);
      if (!admins.has(sender)) {
        await sock.sendMessage(chatJid, { delete: msg.key });
        await reply({ text: `⚠️ ${getLang("antilink.warn", jidNumber(sender))}`, mentions: [sender] });
        return;
      }
    } catch (err) {
      logger?.warn({ err: String(err) }, "anti-link failed (bot admin না?)");
    }
  }

  // nativeOverride command (pp/uid/tid/boxinfo/out-এর মতো FB-broken
  // drop-in-এর WhatsApp equivalent): native-টাই চলবে, goat dispatch বাদ।
  // তবে handlerCheckData-র user/thread record তৈরি বাদ যাবে না।
  const nativeOverride = parsed ? commands.get(parsed.name)?.config?.nativeOverride : false;
  if (nativeOverride && goat) {
    if (!goat.store?.data?.users?.[jidNumber(sender)])
      await goat.usersData?.create(jidNumber(sender)).catch(() => {});
    if (!goat.store?.data?.threads?.[chatJid])
      await goat.threadsData?.create(chatJid).catch(() => {});
  }

  // GoatBot-Pro compatibility: scripts/cmds-এর ফাইল আগে চলবে
  if (goat && !nativeOverride) {
    try {
      if (await goat.handleMessage(msg)) return;
    } catch (err) {
      logger?.error({ err: String(err) }, "goatbot command failed");
      await reply(`❌ ${err.message}`).catch(() => {});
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
  // configCommands.json commandBanned
  if (config.configCommands?.commandBanned?.[cmd.config.name]) return;

  // anti-ban: rate limit + humanizer cooldown (owner বাদ)
  if (antiban) {
    const gate = antiban.checkCommand({ sender, chatJid, commandName: cmd.config.name, isOwner: owner });
    if (!gate.ok) {
      logger?.info?.({ reason: gate.reason, cmd: cmd.config.name }, "anti-ban gate");
      return; // চুপ করে drop — reply দিলেই আরো message বাড়ে
    }
  }
  // GoatBot countDown (default 1s): reply সহ, timestamp সফল run-এর পর
  const countDownSec = cmd.config.countDown ?? 1;
  if (countDownSec > 0 && !owner) {
    const key = `${cmd.config.name}:${jidNumber(sender)}`;
    const last = countDowns.get(key) || 0;
    const waitMs = last + countDownSec * 1000 - Date.now();
    if (waitMs > 0) return reply(L("handlerEvents.waitingForCommand", (waitMs / 1000).toString().slice(0, 3)));
  }

  try {
    if (cmd.config.groupOnly && !group) {
      return reply("❌ এই command শুধু group-এ চলবে।");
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
    });
    countDowns.set(`${cmd.config.name}:${jidNumber(sender)}`, Date.now());
    // GoatBot analytics: globalData analytics count
    goat?.globalData?.get("analytics", "data", {}).then(async (a) => {
      a[cmd.config.name] = (a[cmd.config.name] || 0) + 1;
      await goat.globalData.set("analytics", a, "data");
    }).catch(() => {});
  } catch (err) {
    logger?.error({ err: String(err), cmd: parsed.name }, "command failed");
    const stack = err.stack ? err.stack.split("\n").slice(0, 5).join("\n") : JSON.stringify(err, null, 2);
    await reply(L("handlerEvents.errorOccurred", formatTime(), cmd.config.name, stack)).catch(() => {});
  }
}

// Group join/leave — GoatBot-Pro scripts/events default behavior:
// welcome (custom text placeholder সহ), antileave, checkwarn, logsbot,
// autoUpdateInfoThread (DB sync), goodbye (native)
export async function handleGroupParticipants({ sock, update, store, logger, goat, antiban }) {
  const { id: groupJid, participants, action, author } = update;
  // selfListenEvent=false: bot নিজে add/remove করলে (checkwarn kick,
  // antileave re-add) সেই event আবার handler-এ ঢুকবে না — loop/দ্বিগুণ
  // welcome-goodbye ঠেকায়। অন্য কেউ bot-কে add করলে author অন্য, চলবে।
  if (config.selfListenEvent === false && isSelfActor(sock, author)) return;
  if (shouldLog(config.logEvents, "event"))
    logger?.info?.({ groupJid, action, participants }, "group-participants");
  if (goat) await goat.handleGroupParticipants(update).catch((err) =>
    logger?.warn({ err: String(err) }, "goatbot event failed"));
  const botNumber = jidNumber(sock.user?.id || "");
  const threadRec = goat?.store?.data?.threads?.[groupJid] || null;
  const meta = await (sock.__groupCache ? sock.__groupCache.fetch(sock, groupJid) : sock.groupMetadata?.(groupJid)).catch(() => null);
  const groupName = meta?.subject || threadRec?.threadName || "group";
  // autoUpdateInfoThread: DB sync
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
    // logsbot: bot নিজে add/kick হলে adminBot-দের DM log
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
      // checkwarn: 3+ warn থাকলে kick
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
        : `👋 ${getLang("welcome.message", num, groupName)}\nসব command দেখতে লিখো: ${config.prefix}menu`;
      // welcome canvas card (events.welcomeCard.enable) — avatar privacy-তে
      // না পেলে initials, card বানাতে fail হলে plain text fallback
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
          logger?.warn({ err: String(err) }, "welcome card failed, text fallback");
        }
      }
      if (!sent) await send(groupJid, { text, mentions: [jid] }).catch(() => {});
    } else if (action === "remove") {
      // antileave: নিজে leave করলে (author == leaver) আবার add
      if (config.events?.antileave !== false && author && jidNumber(author) === num) {
        if (antiban?.checkGroupOp?.().ok !== false) await sock.groupParticipantsUpdate?.(groupJid, [jid], "add").catch(() => {});
        await send(groupJid, { text: `😏 @${num}, পালানো যাবে না — আবার add করে দিলাম!`, mentions: [jid] }).catch(() => {});
        continue;
      }
      if (!store.group(groupJid).welcome) continue;
      await send(groupJid, { text: `👋 ${getLang("goodbye.message", num)}`, mentions: [jid] }).catch(() => {});
    }
  }
}

// reactUnsend: নির্দিষ্ট emoji react দিলে ওই message delete (GoatBot config.reactUnsend)
export async function handleReaction({ sock, reaction, goat, logger }) {
  // selfListenEvent=false: নিজের reaction onReaction/reactUnsend চালাবে না
  if (config.selfListenEvent === false &&
      (reaction?.key?.fromMe || isSelfActor(sock, reaction?.key?.participant))) return;
  if (shouldLog(config.logEvents, "message_reaction"))
    logger?.info?.({ emoji: reaction?.reaction?.text }, "reaction");
  if (goat) await goat.handleReaction(reaction).catch((err) =>
    logger?.error({ err: String(err) }, "goatbot onReaction failed"));
  const ru = config.reactUnsend;
  if (!ru?.enable) return;
  const emoji = reaction?.reaction?.text;
  const key = reaction?.key;
  if (!emoji || !key?.remoteJid || !(ru.emojis || []).includes(emoji)) return;
  const reactor = key.participant || key.remoteJid;
  if (ru.onlyAdmin && !isOwner(reactor) && !key.fromMe) return;
  const targetKey = reaction.reaction.key;
  if (!targetKey) return;
  await sock.sendMessage(key.remoteJid, { delete: targetKey }).catch((err) =>
    logger?.warn({ err: String(err) }, "reactUnsend failed (bot admin না?)"));
}

// groups.update -> GoatBot onEvent (log:thread-name / log:thread-image / log:thread-admins equivalent)
// Baileys groups.update-এ author থাকে না, তাই selfListenEvent এখানে gate করা যায় না
export async function handleGroupUpdate({ sock, updates, goat, logger }) {
  for (const u of updates || []) {
    const logMessageType = u.subject != null ? "log:thread-name"
      : u.desc != null ? "log:thread-description" : "log:thread-admins";
    if (goat) await goat.handleGroupUpdate?.({ ...u, logMessageType }).catch((err) =>
      logger?.warn({ err: String(err) }, "goatbot group update failed"));
  }
}
