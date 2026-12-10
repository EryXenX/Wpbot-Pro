// Message এলে এখানে আসে — GoatBot-Pro handler flow-এর WhatsApp সংস্করণ:
// antiInbox / whiteList / adminOnly gate, anti-link, GoatBot compat layer,
// তারপর native prefix command (role, countDown, aliases, commandBanned)।
// সব reply anti-ban layer দিয়ে যায় (typing + random delay + rate limit)।
// Role: 0 = সবাই, 1 = group admin, 2 = bot owner (adminBot)।

import { config, isOwner } from "../config.js";
import { getText, getSender, isGroup, parseCommand, hasLink, jidNumber } from "../func/utils.js";
import { getLang } from "../func/lang.js";

export async function groupAdmins(sock, groupJid) {
  const meta = await sock.groupMetadata(groupJid);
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
  if (msg.key.fromMe && (!config.selfListen || !parseCommand(text, config.prefix))) return;
  const group = isGroup(chatJid);
  antiban?.noteIncoming(chatJid);
  if (config.logEvents?.message && !config.logEvents?.disableAll)
    logger?.info?.({ chatJid, sender, group }, "message");

  const reply = (content) => {
    const payload = typeof content === "string" ? { text: content } : content;
    const sendFn = () => sock.sendMessage(chatJid, payload, { quoted: msg });
    if (!antiban) return sendFn();
    return antiban.send({ sock, chatJid, text: payload.text || "", isReply: true }, sendFn);
  };

  // ---- GoatBot gate-গুলো: antiInbox / whiteList / adminOnly
  if (!owner) {
    if (config.antiInbox && !group) return;
    if (config.whiteListMode.enable && !config.whiteListMode.whiteListIds.includes(jidNumber(sender))) return;
    if (config.whiteListModeThread.enable && !config.whiteListModeThread.whiteListThreadIds.includes(chatJid)) return;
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

  // noPrefix: admin prefix ছাড়াও command চালাতে পারবে (GoatBot config.noPrefix)
  let parsed = parseCommand(text, config.prefix);
  if (!parsed && config.noPrefix?.enable && owner && text) {
    const parts = text.split(/\s+/);
    if (commands.has(parts[0].toLowerCase()))
      parsed = { name: parts[0].toLowerCase(), args: parts.slice(1), raw: text };
  }

  // adminOnly mode: শুধু adminBot, ignoreCommand বাদে
  if (config.adminOnly?.enable && !owner) {
    const ignore = (config.adminOnly.ignoreCommand || []).map((s) => String(s).toLowerCase());
    if (!parsed || !ignore.includes(parsed.name)) {
      if (parsed && !config.hideNotiMessage?.adminOnly) await reply(getLang("handler.adminOnly"));
      return;
    }
  }

  // GoatBot-Pro compatibility: scripts/cmds-এর ফাইল আগে চলবে
  if (goat) {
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
    if (!config.hideNotiMessage?.commandNotFound && config.raw?.showCommandNotFound)
      await reply(getLang("handler.commandNotFound", parsed.name, config.prefix));
    return; // default চুপ — spam/ban risk কম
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
    const cd = antiban.checkCountDown({
      sender,
      commandName: cmd.config.name,
      countDownSec: cmd.config.countDown || 0,
    });
    if (!cd.ok) return;
  }

  try {
    if (cmd.config.groupOnly && !group) {
      return reply("❌ এই command শুধু group-এ চলবে।");
    }
    const role = cmd.config.role || 0;
    if (role === 2 && !owner) {
      if (!config.hideNotiMessage?.needRoleToUseCmd) return reply(getLang("handler.needRole", 2));
      return;
    }
    if (role === 1 && group && !owner) {
      const { admins } = await groupAdmins(sock, chatJid);
      if (!admins.has(sender)) {
        if (!config.hideNotiMessage?.needRoleToUseCmd) return reply(getLang("handler.needRole", 1));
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
  } catch (err) {
    logger?.error({ err: String(err), cmd: parsed.name }, "command failed");
    await reply("❌ Command চালাতে সমস্যা হয়েছে, আবার try করো।").catch(() => {});
  }
}

// Group-এ কেউ join/leave করলে welcome/goodbye (group setting-এ welcome on থাকলে)
export async function handleGroupParticipants({ sock, update, store, logger, goat, antiban }) {
  const { id: groupJid, participants, action } = update;
  if (goat) await goat.handleGroupParticipants(update).catch((err) =>
    logger?.warn({ err: String(err) }, "goatbot event failed"));
  if (!store.group(groupJid).welcome) return;
  try {
    const meta = await sock.groupMetadata(groupJid).catch(() => null);
    const groupName = meta?.subject || "group";
    for (const jid of participants || []) {
      const text =
        action === "add"
          ? `👋 ${getLang("welcome.message", jidNumber(jid), groupName)}\nসব command দেখতে লিখো: ${config.prefix}menu`
          : action === "remove"
            ? `👋 ${getLang("goodbye.message", jidNumber(jid))}`
            : null;
      if (!text) continue;
      const payload = { text, mentions: [jid] };
      const sendFn = () => sock.sendMessage(groupJid, payload);
      if (antiban) await antiban.send({ sock, chatJid: groupJid, text, isReply: true }, sendFn);
      else await sendFn();
    }
  } catch (err) {
    logger?.warn({ err: String(err) }, "welcome failed");
  }
}

// reactUnsend: নির্দিষ্ট emoji react দিলে ওই message delete (GoatBot config.reactUnsend)
export async function handleReaction({ sock, reaction, goat, logger }) {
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
