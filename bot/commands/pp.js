// GoatBot pp-এর WhatsApp equivalent: Facebook graph avatar-এর বদলে
// Baileys profilePictureUrl। Privacy-তে ছবি না পেলে text fallback।
// nativeOverride: drop-in pp (FB avatar) চলবে না বলে native-টা আগে চলবে।

import { getMentioned, getQuoted, isGroup, jidNumber, toJid } from "../../func/utils.js";

export default {
  config: {
    name: "pp",
    aliases: ["profilepic"],
    category: "general",
    description: "নিজের/mention করা user-এর/ group-এর profile picture",
    usage: "pp [@user] | pp group",
    role: 0,
    nativeOverride: true,
  },
  async run({ sock, msg, chatJid, sender, args, reply }) {
    let target = getMentioned(msg)[0] || getQuoted(msg)?.participant || null;
    if (!target && (args[0] || "").toLowerCase() === "group") {
      if (!isGroup(chatJid)) return reply("❌ এটা group না — group-এ গিয়ে pp group দাও।");
      target = chatJid;
    }
    if (!target && args[0]) target = toJid(args[0]);
    if (!target) target = sender;
    const label = isGroup(target) ? "Group" : `@${jidNumber(target)}`;
    let url = null;
    try {
      url = await sock.profilePictureUrl(target, "image");
    } catch {}
    if (!url)
      return reply({
        text: `ℹ️ ${label}-এর profile picture পাওয়া যায়নি (privacy setting বা ছবি নাই)।`,
        mentions: isGroup(target) ? [] : [target],
      });
    return reply({
      image: { url },
      caption: `🖼️ ${label}-এর profile picture`,
      mentions: isGroup(target) ? [] : [target],
    });
  },
};
