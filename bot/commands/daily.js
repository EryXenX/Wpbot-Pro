import { formatMoney } from "../../func/utils.js";

export default {
  config: {
    name: "daily",
    aliases: ["claim"],
    category: "economy",
    description: "Claim daily free coins (once every 24 hours)",
    usage: "daily",
    role: 0,
  },
  async run({ sender, store, reply }) {
    const res = store.claimDaily(sender);
    if (!res.ok) {
      const h = Math.floor(res.waitMs / 3600000);
      const m = Math.ceil((res.waitMs % 3600000) / 60000);
      return reply(`⏳ Today's daily already claimed. Claim again in ${h}h ${m}m.\nBalance: ${formatMoney(res.balance)}`);
    }
    return reply(`🎁 Daily reward: +${formatMoney(res.amount)}\n💰 Balance: ${formatMoney(res.balance)}`);
  },
};
