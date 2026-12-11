// GoatBot setavt-এর WhatsApp equivalent: bot-এর নিজের profile picture
// বদলায় (updateProfilePicture)। Bot account-এর profile বলে owner only
// (role 2)। ছবিকে reply করে বা caption-এ command দিয়ে চালাতে হয়।

import { applyPicture } from "../../func/set-picture.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "setavt",
    aliases: ["changeavt", "setavatar"],
    category: "admin",
    description: "Bot-এর profile picture বদলানো (owner only, ছবিতে reply করে)",
    usage: "ছবিতে reply করে: setavt",
    role: 2,
    nativeOverride: true,
  },
  async run({ sock, msg, reply, downloadMedia }) {
    const own = sock.user?.id ? `${jidNumber(sock.user.id)}@s.whatsapp.net` : null;
    if (!own) return reply("❌ Bot-এর নিজের নম্বর পাওয়া যায়নি (connection ready না?)।");
    return applyPicture({
      sock, msg, targetJid: own, reply, download: downloadMedia,
      okText: "✅ Bot-এর profile picture বদলে গেছে।",
      failText: "❌ Profile picture বসানো যায়নি — ছবিটা আবার পাঠিয়ে try করো।",
    });
  },
};
