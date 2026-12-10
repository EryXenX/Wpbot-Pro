import { formatMoney } from "../../func/utils.js";

export default {
  config: {
    name: "daily",
    category: "economy",
    description: "প্রতিদিনের free coin নেওয়া (24 ঘণ্টায় একবার)",
    usage: "daily",
    role: 0,
  },
  async run({ sender, store, reply }) {
    const res = store.claimDaily(sender);
    if (!res.ok) {
      const h = Math.floor(res.waitMs / 3600000);
      const m = Math.ceil((res.waitMs % 3600000) / 60000);
      return reply(`⏳ আজকের daily নেওয়া হয়ে গেছে। আবার পাবে ${h}h ${m}m পরে।\nBalance: ${formatMoney(res.balance)}`);
    }
    return reply(`🎁 Daily reward: +${formatMoney(res.amount)}\n💰 Balance: ${formatMoney(res.balance)}`);
  },
};
