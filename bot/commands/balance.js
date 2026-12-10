import { formatMoney, getMentioned, jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "balance",
    aliases: ["bal", "money"],
    category: "economy",
    description: "তোমার (বা mention করা কারো) balance দেখা",
    usage: "balance [@user]",
    role: 0,
  },
  async run({ msg, sender, store, reply }) {
    const target = getMentioned(msg)[0] || sender;
    return reply(`💰 @${jidNumber(target)}-এর balance: ${formatMoney(store.balance(target))}`);
  },
};
