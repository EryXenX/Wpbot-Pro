export default {
  config: {
    name: "up",
    aliases: ["uptime", "status", "sysinfo"],
    category: "general",
    description: "Bot uptime and status",
    usage: "up",
    role: 0,
    nativeOverride: true,
  },
  async run({ reply, startedAt, config }) {
    const sec = Math.floor((Date.now() - (startedAt || Date.now())) / 1000);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const uptime = d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m ${s}s`;
    return reply(
      `🟢 *${config.botName} is online*\n` +
        `› Uptime: ${uptime}\n` +
        `› Prefix: ${config.prefix}\n` +
        `› Type ${config.prefix}help to see all commands`
    );
  },
};
