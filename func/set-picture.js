// Shared part of setavt/groupimage: downloads the command message's own image
// (command in caption) or the replied-to image and sets it as profile/group
// picture. Download injectable (for tests), default Baileys.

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
  if (!target) return reply("❌ Reply to an image, or send the command in an image caption.");
  try {
    const buffer = await (download || downloadMediaMessage)(target, "buffer", {});
    if (!buffer?.length) throw new Error("empty download");
    await sock.updateProfilePicture(targetJid, buffer);
  } catch {
    return reply(failText);
  }
  return reply(okText);
}
