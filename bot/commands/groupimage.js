// GoatBot groupimage-এর WhatsApp equivalent: group-এর ছবি বদলায়
// (updateProfilePicture group JID-তে)। Group admin only (role 1);
// bot নিজে admin না হলে WhatsApp reject করবে — সেটা message-এ জানানো হয়।

import { applyPicture } from "../../func/set-picture.js";

export default {
  config: {
    name: "groupimage",
    aliases: ["setgroupimage", "gcimage"],
    category: "group",
    description: "Group-এর ছবি বদলানো (admin only, ছবিতে reply করে)",
    usage: "ছবিতে reply করে: groupimage",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, msg, chatJid, reply, downloadMedia }) {
    return applyPicture({
      sock, msg, targetJid: chatJid, reply, download: downloadMedia,
      okText: "✅ Group-এর ছবি বদলে গেছে।",
      failText: "❌ Group-এর ছবি বসানো যায়নি — bot group admin কিনা দেখো, তারপর আবার try করো।",
    });
  },
};
