// GoatBot uid-এর WhatsApp equivalent: Facebook UID-র বদলে WhatsApp
// নম্বর + JID। nativeOverride — drop-in-এর বদলে native চলবে।

import { getMentioned, getQuoted, jidNumber, toJid } from "../../func/utils.js";

export default {
  config: {
    name: "uid",
    aliases: ["userid"],
    category: "general",
    description: "নিজের/mention করা user-এর WhatsApp নম্বর ও JID",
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
