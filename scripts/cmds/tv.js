const fs = require("fs-extra");
const axios = require("axios");
const { loadImage, createCanvas } = require("canvas");

const TV_URL = "https://i.ibb.co.com/PGLWQvv4/realistic-vintage-tv-cut-out-front-view-of-antique-crt-television-png-1.png";

module.exports = {
  config: {
    name: "tv",
    version: "1.1.0",
    author: "EryXenX",
    countDown: 5,
    role: 0,
    description: {
      en: "Put someone on a vintage TV screen",
      bn: "কাউকে পুরনো টিভিতে দেখাও",
      hi: "Kisi ko purane TV par dikhao",
      tl: "Ilagay ang isa sa vintage TV screen",
      ar: "ضع شخصاً على شاشة تلفاز قديم"
    },
    category: "fun",
    guide: { en: "{pn} @mention or reply to a message" }
  },

  langs: {
    en: { noMention: "❌ | Mention someone or reply to a message!", noPic: "❌ | Could not get their profile picture (privacy settings or no picture).", error: "❌ | Failed to generate. Try again." },
    bn: { noMention: "❌ | কাউকে mention করুন বা reply করুন!", noPic: "❌ | Profile picture পাওয়া যায়নি (privacy বা ছবি নেই)।", error: "❌ | তৈরি করতে সমস্যা হয়েছে।" },
    hi: { noMention: "❌ | Kisi ko mention karein ya reply karein!", noPic: "❌ | Profile picture nahi mili (privacy ya photo nahi hai).", error: "❌ | Banana fail hua." },
    tl: { noMention: "❌ | Mag-mention ng isa o mag-reply!", noPic: "❌ | Hindi makuha ang profile picture (privacy o walang larawan).", error: "❌ | Hindi nagawa." },
    ar: { noMention: "❌ | أشر إلى شخص أو رد على رسالة!", noPic: "❌ | تعذر الحصول على صورة الملف الشخصي.", error: "❌ | فشل الإنشاء." }
  },

  onStart: async function ({ event, message, usersData, getLang }) {
    const mentionID = Object.keys(event.mentions || {})[0] || (event.messageReply ? event.messageReply.senderID : null);
    if (!mentionID) return message.reply(getLang("noMention"));

    let avatarUrl = null;
    try {
      avatarUrl = await usersData.getAvatarUrl(mentionID);
    } catch (_) {}
    if (!avatarUrl) return message.reply(getLang("noPic"));

    const cacheDir = __dirname + "/cache";
    const ts = Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const outputPath = cacheDir + "/tv_out_" + ts + ".jpg";
    try {
      await fs.ensureDir(cacheDir);
      const tvCachePath = cacheDir + "/tv_frame.png";
      const fetchRetry = async (url) => {
        let lastErr;
        for (let i = 0; i < 3; i++) {
          try {
            const res = await axios.get(url, { responseType: "arraybuffer", timeout: 30000 });
            return Buffer.from(res.data);
          } catch (err) { lastErr = err; }
        }
        throw lastErr;
      };
      let tvBuffer;
      if (await fs.pathExists(tvCachePath)) {
        tvBuffer = await fs.readFile(tvCachePath);
      } else {
        tvBuffer = await fetchRetry(TV_URL);
        await fs.writeFile(tvCachePath, tvBuffer).catch(() => {});
      }
      const avatarBuffer = await fetchRetry(avatarUrl);
      const tvRes = { data: tvBuffer };
      const avatarRes = { data: avatarBuffer };

      const tvImg = await loadImage(Buffer.from(tvRes.data));
      const avatarImg = await loadImage(Buffer.from(avatarRes.data));

      const W = tvImg.width;
      const H = tvImg.height;
      const canvas = createCanvas(W, H);
      const ctx = canvas.getContext("2d");

      const sx = Math.round(W * 140 / 900), sy = Math.round(H * 110 / 700);
      const sw = Math.round(W * 480 / 900), sh = Math.round(H * 450 / 700);

      ctx.drawImage(avatarImg, sx, sy, sw, sh);
      ctx.drawImage(tvImg, 0, 0, W, H);

      fs.writeFileSync(outputPath, canvas.toBuffer("image/jpeg", { quality: 0.92 }));

      await message.reply({ body: "", attachment: fs.createReadStream(outputPath) });
    } catch (err) {
      console.error("TV Error:", err.message || err);
      await message.reply(getLang("error")).catch(() => {});
    } finally {
      try { fs.unlinkSync(outputPath); } catch (_) {}
    }
  }
};
