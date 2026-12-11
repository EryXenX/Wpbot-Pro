import { formatMoney, getMentioned, jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "balance",
    aliases: ["bal", "money"],
    category: "economy",
    description: "Check your (or a mentioned user's) balance",
    usage: "balance [@user]",
    role: 0,
  },
  async run({ msg, sender, store, reply }) {
    const target = getMentioned(msg)[0] || sender;
    return reply(`💰 Balance of @${jidNumber(target)}: ${formatMoney(store.balance(target))}`);
  },
};
