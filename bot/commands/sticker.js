// Replying to an image with /sticker makes and sends a WhatsApp sticker (512x512 webp).
// Video stickers need ffmpeg — that gives a placeholder message for now.

import { downloadMediaMessage } from "@whiskeysockets/baileys";
import sharp from "sharp";
import { getQuoted } from "../../func/utils.js";

export default {
  config: {
    name: "sticker",
    aliases: ["s"],
    category: "media",
    description: "Make a sticker by replying to an image",
    usage: "Reply to an image: sticker",
    role: 0,
  },
  async run({ sock, msg, chatJid, reply }) {
    const quoted = getQuoted(msg);
    const own = msg.message?.imageMessage ? { message: msg.message } : null;
    const target = quoted?.message?.imageMessage ? quoted : own;

    if (!target) {
      if (quoted?.message?.videoMessage) {
        return reply("🎬 Video stickers are not here yet (ffmpeg needed) — try with an image.");
      }
      return reply("❌ Reply to an image and type sticker.");
    }

    const buffer = await downloadMediaMessage(
      { key: msg.key, message: target.message },
      "buffer",
      {}
    );
    const webp = await sharp(buffer)
      .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp()
      .toBuffer();
    return sock.sendMessage(chatJid, { sticker: webp }, { quoted: msg });
  },
};
