// WhatsApp equivalent of GoatBot groupimage: changes the group picture
// (updateProfilePicture on the group JID). Group admin only (role 1);
// if the bot itself is not admin, WhatsApp will reject it — that is reported in a message.

import { applyPicture } from "../../func/set-picture.js";

export default {
  config: {
    name: "groupimage",
    aliases: ["setgroupimage", "gcimage"],
    category: "group",
    description: "Change the group picture (admin only, reply to an image)",
    usage: "Reply to an image: groupimage",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, msg, chatJid, reply, downloadMedia }) {
    return applyPicture({
      sock, msg, targetJid: chatJid, reply, download: downloadMedia,
      okText: "✅ Group picture changed.",
      failText: "❌ Could not set the group picture — check whether the bot is a group admin, then try again.",
    });
  },
};
