import crypto from "node:crypto";
import { getText, jidNumber } from "../func/utils.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function describeMsg(msg) {
  const m = msg?.message || {};
  const types = Object.keys(m);
  return {
    id: String(msg?.key?.id || ""),
    fromMe: !!msg?.key?.fromMe,
    types,
    text: getText(msg).slice(0, 300),
    hasImage: !!m.imageMessage,
    hasVideo: !!m.videoMessage,
    gifPlayback: !!m.videoMessage?.gifPlayback,
  };
}

export async function runSelfTest({ sock, commands, store, startedAt, logger, goat, antiban, handleMessage, handleReaction }) {
  if (!sock?.user?.id) throw new Error("socket not connected");
  const selfJid = `${jidNumber(sock.user.id)}@s.whatsapp.net`;
  const results = [];
  const seen = [];
  const revoked = [];
  const known = new Set();
  let running = true;

  const onUpsert = ({ messages }) => {
    for (const msg of messages || []) {
      if (msg?.key?.remoteJid !== selfJid) continue;
      seen.push({ at: Date.now(), msg, info: describeMsg(msg) });
    }
  };
  const onUpdate = (updates) => {
    for (const u of updates || []) {
      const proto = u?.update?.message?.protocolMessage;
      if (proto?.type === 0 || proto?.key?.id) revoked.push(String(proto.key?.id || u.key?.id || ""));
      if (u?.update?.messageStubType) revoked.push(String(u.key?.id || ""));
    }
  };
  const onDelete = (item) => {
    for (const k of item?.keys || []) revoked.push(String(k.id || ""));
  };
  sock.ev.on("messages.upsert", onUpsert);
  sock.ev.on("messages.update", onUpdate);
  sock.ev.on("messages.delete", onDelete);

  const waitFor = async (pred, timeoutMs) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const hit = pred();
      if (hit) return hit;
      await sleep(400);
    }
    return null;
  };
  const newRepliesSince = (mark) =>
    seen.slice(mark).filter((s) => s.msg.key.fromMe && !known.has(s.info.id));
  const waitReply = async (mark, timeoutMs, pred = () => true) =>
    waitFor(() => newRepliesSince(mark).find((s) => pred(s.info)) || null, timeoutMs);

  const inject = async (text, { quoted = null, mentions = [] } = {}) => {
    const id = crypto.randomBytes(16).toString("hex").toUpperCase();
    known.add(id);
    const contextInfo = {};
    if (mentions.length) contextInfo.mentionedJid = mentions;
    if (quoted) {
      contextInfo.stanzaId = quoted.key.id;
      contextInfo.participant = quoted.key.participant || selfJid;
      contextInfo.quotedMessage = quoted.message;
    }
    const msg = {
      key: { remoteJid: selfJid, fromMe: true, id },
      message: { extendedTextMessage: { text, contextInfo } },
      messageTimestamp: Math.floor(Date.now() / 1000),
      pushName: "SelfTest",
    };
    await handleMessage({ sock, msg, commands, store, startedAt, logger, goat, antiban });
    return msg;
  };

  const sendReal = async (content, opts = {}) => {
    const sent = await sock.sendMessage(selfJid, content, opts);
    if (sent?.key?.id) known.add(String(sent.key.id));
    return sent;
  };

  const step = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      results.push({ name, pass: !!detail?.pass, ms: Date.now() - t0, ...detail });
      logger?.info?.(`SelfTest ${name}: ${detail?.pass ? "PASS" : "FAIL"} ${detail?.evidence || ""}`);
    } catch (err) {
      results.push({ name, pass: false, ms: Date.now() - t0, evidence: String(err?.message || err) });
      logger?.warn?.(`SelfTest ${name}: FAIL ${err?.message || err}`);
    }
  };

  const commandStep = async (name, text, { quoted = null, mentions = [], timeoutMs = 30000, pred } = {}) => {
    await step(name, async () => {
      let mark = seen.length;
      const content = { text };
      if (mentions.length) content.mentions = mentions;
      await sendReal(content, quoted ? { quoted } : {});
      let reply = await waitReply(mark, 5000, pred);
      let mode = "real-send";
      if (!reply) {
        mark = seen.length;
        await inject(text, { quoted, mentions });
        reply = await waitReply(mark, timeoutMs, pred);
        mode = "synthetic-inject";
      }
      const all = newRepliesSince(mark).map((s) => s.info);
      return {
        pass: !!reply,
        mode,
        evidence: reply ? `reply types=${reply.info.types.join(",")} text=${JSON.stringify(reply.info.text.slice(0, 120))}` : `no reply, seen=${JSON.stringify(all)}`,
        replies: all,
      };
    });
  };

  try {
    await sendReal({ text: "🧪 Wpbot-Pro self-test start" });
    await sleep(1500);

    await commandStep("ping", "/ping", { pred: (i) => /pong/i.test(i.text) });
    await commandStep("help", "/help", {
      timeoutMs: 45000,
      pred: (i) => i.hasVideo || i.hasImage || /command/i.test(i.text),
    });
    const helpReplies = results.find((r) => r.name === "help")?.replies || [];
    results.push({
      name: "help-gif",
      pass: helpReplies.some((r) => r.hasVideo && r.gifPlayback),
      evidence: `help replies=${JSON.stringify(helpReplies.map((r) => ({ types: r.types, gif: r.gifPlayback, text: r.text.slice(0, 60) })))}`,
    });

    await commandStep("tv-mention", `/tv @${jidNumber(selfJid)}`, {
      mentions: [selfJid],
      timeoutMs: 60000,
      pred: (i) => i.hasImage,
    });

    const tvTarget = await sendReal({ text: "🧪 tv quoted target" });
    await sleep(1000);
    await commandStep("tv-quoted", "/tv", {
      quoted: tvTarget,
      timeoutMs: 60000,
      pred: (i) => i.hasImage,
    });

    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
      "base64"
    );
    const imgMsg = await sendReal({ image: png, caption: "🧪 imgbb test image" });
    await sleep(1500);
    await commandStep("imgbb-quoted", "/imgbb", {
      quoted: imgMsg,
      timeoutMs: 90000,
      pred: (i) => /https?:\/\//.test(i.text),
    });

    const unsendTarget = await sendReal({ text: "🧪 unsend target - should disappear" });
    if (goat?.sentIds) goat.sentIds.add(String(unsendTarget.key.id));
    if (goat?.keyStore) goat.keyStore.set(String(unsendTarget.key.id), unsendTarget.key);
    if (goat?.msgStore) goat.msgStore.set(String(unsendTarget.key.id), unsendTarget);
    await sleep(1000);
    await step("unsend", async () => {
      const targetId = String(unsendTarget.key.id);
      await sendReal({ text: "/unsend" }, { quoted: unsendTarget });
      let gone = await waitFor(() => revoked.includes(targetId), 8000);
      let mode = "real-send";
      if (!gone) {
        await inject("/unsend", { quoted: unsendTarget });
        gone = await waitFor(() => revoked.includes(targetId), 12000);
        mode = "synthetic-inject";
      }
      return { pass: !!gone, mode, evidence: `revokedIds=${JSON.stringify(revoked)} target=${targetId}` };
    });

    const reactTarget = await sendReal({ text: "🧪 react-unsend target - should disappear" });
    if (goat?.sentIds) goat.sentIds.add(String(reactTarget.key.id));
    if (goat?.keyStore) goat.keyStore.set(String(reactTarget.key.id), reactTarget.key);
    if (goat?.msgStore) goat.msgStore.set(String(reactTarget.key.id), reactTarget);
    await sleep(1000);
    await step("react-unsend", async () => {
      const targetId = String(reactTarget.key.id);
      await sock.sendMessage(selfJid, { react: { text: "😡", key: reactTarget.key } });
      let gone = await waitFor(() => revoked.includes(targetId), 12000);
      let mode = "real-react";
      if (!gone) {
        await handleReaction({
          sock,
          goat,
          logger,
          reaction: {
            key: { remoteJid: selfJid, fromMe: true, id: crypto.randomBytes(8).toString("hex").toUpperCase(), participant: selfJid },
            reaction: { text: "😡", key: reactTarget.key },
          },
        });
        gone = await waitFor(() => revoked.includes(targetId), 12000);
        mode = "synthetic-reaction";
      }
      return { pass: !!gone, mode, evidence: `revokedIds=${JSON.stringify(revoked)} target=${targetId}` };
    });

    const summary = results.map((r) => `${r.pass ? "✅" : "❌"} ${r.name}`).join("\n");
    await sendReal({ text: `🧪 Self-test done\n${summary}` }).catch(() => {});
  } finally {
    running = false;
    sock.ev.off?.("messages.upsert", onUpsert);
    sock.ev.off?.("messages.update", onUpdate);
    sock.ev.off?.("messages.delete", onDelete);
  }
  return { selfJid: selfJid.replace(/\d(?=\d{2}@)/g, "*"), results, revoked };
}
