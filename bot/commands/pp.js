// WhatsApp equivalent of GoatBot pp: Baileys profilePictureUrl instead of
// the Facebook graph avatar. Text fallback if privacy hides the picture.
// nativeOverride: the native one runs first since drop-in pp (FB avatar) will not work.

import { getMentioned, getQuoted, isGroup, jidNumber, toJid } from "../../func/utils.js";

export default {
  config: {
    name: "pp",
    aliases: ["profilepic"],
    category: "general",
    description: "Your / a mentioned user's / the group's profile picture",
    usage: "pp [@user] | pp group",
    role: 0,
    nativeOverride: true,
  },
  async run({ sock, msg, chatJid, sender, args, reply }) {
    let target = getMentioned(msg)[0] || getQuoted(msg)?.participant || null;
    if (!target && (args[0] || "").toLowerCase() === "group") {
      if (!isGroup(chatJid)) return reply("❌ This is not a group — go to a group and use pp group.");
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
        text: `ℹ️ Could not get ${label}'s profile picture (privacy settings or no picture).`,
        mentions: isGroup(target) ? [] : [target],
      });
    return reply({
      image: { url },
      caption: `🖼️ ${label}'s profile picture`,
      mentions: isGroup(target) ? [] : [target],
    });
  },
};
