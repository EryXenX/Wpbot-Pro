import { uptimeText } from "../../func/utils.js";

export default {
  config: {
    name: "ping",
    category: "general",
    description: "Whether the bot is online + response time",
    usage: "ping",
    role: 0,
  },
  async run({ reply, startedAt }) {
    const t0 = Date.now();
    await reply("🏓 Pong!");
    const ms = Date.now() - t0;
    return reply(`⚡ Response: ${ms}ms\n⏱️ Uptime: ${uptimeText(startedAt)}`);
  },
};
