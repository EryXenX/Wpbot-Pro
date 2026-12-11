// WhatsApp equivalent of GoatBot setavt: changes the bot's own profile picture
// (updateProfilePicture). Owner only since it is the bot account's profile
// (role 2). Run it by replying to an image or putting the command in the caption.

import { applyPicture } from "../../func/set-picture.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "setavt",
    aliases: ["changeavt", "setavatar"],
    category: "admin",
    description: "Change the bot's profile picture (owner only, reply to an image)",
    usage: "Reply to an image: setavt",
    role: 2,
    nativeOverride: true,
  },
  async run({ sock, msg, reply, downloadMedia }) {
    const own = sock.user?.id ? `${jidNumber(sock.user.id)}@s.whatsapp.net` : null;
    if (!own) return reply("❌ Could not get the bot's own number (connection not ready?).");
    return applyPicture({
      sock, msg, targetJid: own, reply, download: downloadMedia,
      okText: "✅ Bot's profile picture changed.",
      failText: "❌ Could not set the profile picture — send the image again and try.",
    });
  },
};
