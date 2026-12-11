// setavt/groupimage-এর shared অংশ: command message-এর নিজের ছবি
// (caption-এ command) বা reply করা ছবি download করে profile/group
// picture বসায়। download inject করা যায় (test-এর জন্য), default Baileys।

import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { getQuoted, unwrapMessage } from "./utils.js";

export function imageMessageOf(msg) {
  const own = unwrapMessage(msg?.message);
  if (own?.imageMessage) return { key: msg.key, message: own };
  const quoted = getQuoted(msg);
  const qm = unwrapMessage(quoted?.message);
  if (qm?.imageMessage) return { key: msg.key, message: qm };
  return null;
}

export async function applyPicture({ sock, msg, targetJid, reply, download, okText, failText }) {
  const target = imageMessageOf(msg);
  if (!target) return reply("❌ একটা ছবিকে reply করে, অথবা ছবির caption-এ command লিখে পাঠাও।");
  try {
    const buffer = await (download || downloadMediaMessage)(target, "buffer", {});
    if (!buffer?.length) throw new Error("empty download");
    await sock.updateProfilePicture(targetJid, buffer);
  } catch {
    return reply(failText);
  }
  return reply(okText);
}
