// ছবিকে reply করে /sticker দিলে WhatsApp sticker (512x512 webp) বানিয়ে পাঠায়।
// Video sticker-এর জন্য ffmpeg লাগবে — সেটা এখন placeholder message দেয়।

import { downloadMediaMessage } from "@whiskeysockets/baileys";
import sharp from "sharp";
import { getQuoted } from "../../func/utils.js";

export default {
  config: {
    name: "sticker",
    aliases: ["s"],
    category: "media",
    description: "ছবিকে reply করে sticker বানানো",
    usage: "ছবিতে reply করে: sticker",
    role: 0,
  },
  async run({ sock, msg, chatJid, reply }) {
    const quoted = getQuoted(msg);
    const own = msg.message?.imageMessage ? { message: msg.message } : null;
    const target = quoted?.message?.imageMessage ? quoted : own;

    if (!target) {
      if (quoted?.message?.videoMessage) {
        return reply("🎬 Video sticker এখনো আসেনি (ffmpeg লাগবে) — ছবি দিয়ে try করো।");
      }
      return reply("❌ একটা ছবিকে reply করে sticker লিখো।");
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
