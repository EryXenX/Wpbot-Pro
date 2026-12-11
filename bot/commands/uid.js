// WhatsApp equivalent of GoatBot uid: WhatsApp number + JID instead of
// Facebook UID. nativeOverride — the native one runs instead of the drop-in.

import { getMentioned, getQuoted, jidNumber, toJid } from "../../func/utils.js";

export default {
  config: {
    name: "uid",
    aliases: ["userid"],
    category: "general",
    description: "Your / a mentioned user's WhatsApp number and JID",
    usage: "uid [@user]",
    role: 0,
    nativeOverride: true,
  },
  async run({ msg, sender, args, reply }) {
    const target =
      getMentioned(msg)[0] || getQuoted(msg)?.participant || toJid(args[0]) || sender;
    return reply({
      text: `🆔 @${jidNumber(target)}\n› Number : ${jidNumber(target)}\n› JID    : ${target}`,
      mentions: [target],
    });
  },
};
