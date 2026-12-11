const fs = require("fs-extra");
const axios = require("axios");
const sharp = require("sharp");

const W = 900, H = 700;
const SX = 108, SY = 126, SW = 522, SH = 406;

function frameSvg(withScreen) {
  const knobs = [189, 308].map((cy, i) => `
    <circle cx="729" cy="${cy}" r="34" fill="#d8c49a" stroke="#2e1c0e" stroke-width="5"/>
    <line x1="729" y1="${cy}" x2="${729 + (i ? -18 : 18)}" y2="${cy + (i ? 16 : -16)}" stroke="#4e2f18" stroke-width="7" stroke-linecap="round"/>`).join("");
  const grill = Array.from({ length: 6 }, (_, i) =>
    `<line x1="666" y1="${406 + i * 16}" x2="792" y2="${406 + i * 16}" stroke="rgba(0,0,0,0.45)" stroke-width="5"/>`).join("");
  const scan = Array.from({ length: 68 }, (_, i) =>
    `<rect x="${SX}" y="${SY + i * 6}" width="${SW}" height="2" fill="rgba(255,255,255,0.06)"/>`).join("");
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2118"/><stop offset="1" stop-color="#171008"/></linearGradient>
    <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a33"/><stop offset="0.5" stop-color="#6f4525"/><stop offset="1" stop-color="#4e2f18"/></linearGradient>
    <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a6ea5"/><stop offset="1" stop-color="#1d3557"/></linearGradient>
    <clipPath id="clip"><rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" rx="48"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <g stroke="#c9c9c9" stroke-width="7" stroke-linecap="round">
    <line x1="450" y1="91" x2="252" y2="14"/><line x1="450" y1="91" x2="666" y2="14"/>
  </g>
  <circle cx="252" cy="14" r="11" fill="#e8e8e8"/><circle cx="666" cy="14" r="11" fill="#e8e8e8"/>
  <rect x="63" y="84" width="774" height="504" rx="42" fill="url(#body)" stroke="#2e1c0e" stroke-width="6"/>
  ${withScreen ? `<g clip-path="url(#clip)"><rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" fill="url(#scr)"/>
    <circle cx="${SX + SW / 2}" cy="${SY + SH * 0.38}" r="65" fill="rgba(255,255,255,0.85)"/>
    <circle cx="${SX + SW / 2}" cy="${SY + SH * 0.95}" r="138" fill="rgba(255,255,255,0.85)"/></g>` : ""}
  <g clip-path="url(#clip)">${scan}</g>
  <rect x="${SX}" y="${SY}" width="${SW}" height="${SH}" rx="48" fill="none" stroke="#1c1007" stroke-width="10"/>
  ${knobs}${grill}
  <g stroke="#2e1c0e" stroke-width="16" stroke-linecap="round">
    <line x1="162" y1="588" x2="117" y2="679"/><line x1="738" y1="588" x2="783" y2="679"/>
  </g></svg>`;
}

async function buildTv(avatarBuffer) {
  const layers = [];
  if (avatarBuffer) {
    const mask = Buffer.from(`<svg width="${SW}" height="${SH}" xmlns="http://www.w3.org/2000/svg"><rect width="${SW}" height="${SH}" rx="48" fill="#fff"/></svg>`);
    const avatar = await sharp(avatarBuffer)
      .resize(SW, SH, { fit: "cover" })
      .composite([{ input: mask, blend: "dest-in" }])
      .png().toBuffer();
    layers.push({ input: avatar, left: SX, top: SY });
  }
  return sharp(Buffer.from(frameSvg(!avatarBuffer)))
    .composite(layers)
    .jpeg({ quality: 90 })
    .toBuffer();
}

module.exports = {
  config: {
    name: "tv",
    version: "1.2.0",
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
    en: { noMention: "❌ | Mention someone or reply to a message!", error: "❌ | Failed to generate. Try again." },
    bn: { noMention: "❌ | কাউকে mention করুন বা reply করুন!", error: "❌ | তৈরি করতে সমস্যা হয়েছে।" },
    hi: { noMention: "❌ | Kisi ko mention karein ya reply karein!", error: "❌ | Banana fail hua." },
    tl: { noMention: "❌ | Mag-mention ng isa o mag-reply!", error: "❌ | Hindi nagawa." },
    ar: { noMention: "❌ | أشر إلى شخص أو رد على رسالة!", error: "❌ | فشل الإنشاء." }
  },

  onStart: async function ({ event, message, usersData, getLang }) {
    const mentionID = Object.keys(event.mentions || {})[0] || (event.messageReply ? event.messageReply.senderID : null);
    if (!mentionID) return message.reply(getLang("noMention"));

    const cacheDir = __dirname + "/cache";
    const outputPath = cacheDir + "/tv_out_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8) + ".jpg";
    try {
      let avatarBuffer = null;
      try {
        const avatarUrl = await Promise.race([
          usersData.getAvatarUrl(mentionID),
          new Promise((r) => setTimeout(() => r(null), 4000)),
        ]);
        if (avatarUrl) {
          const res = await axios.get(avatarUrl, { responseType: "arraybuffer", timeout: 6000 });
          avatarBuffer = Buffer.from(res.data);
        }
      } catch (_) {}

      const jpg = await buildTv(avatarBuffer).catch(() => buildTv(null));
      await fs.ensureDir(cacheDir);
      fs.writeFileSync(outputPath, jpg);
      await message.reply({ body: "", attachment: fs.createReadStream(outputPath) });
    } catch (err) {
      console.error("TV Error:", err.message || err);
      await message.reply(getLang("error")).catch(() => {});
    } finally {
      try { fs.unlinkSync(outputPath); } catch (_) {}
    }
  }
};
