import { listByCategory } from "../commandLoader.js";

export default {
  config: {
    name: "help",
    aliases: ["h"],
    category: "general",
    description: "List of all commands, or details of one command",
    usage: "help [command]",
    role: 0,
  },
  async run({ args, commands, config, reply }) {
    if (args[0]) {
      const cmd = commands.get(args[0].toLowerCase());
      if (!cmd) return reply(`❌ No command named "${args[0]}".`);
      const c = cmd.config;
      return reply(
        `📌 *${config.prefix}${c.name}*\n` +
          `• Description: ${c.description || "-"}\n` +
          `• Usage: ${config.prefix}${c.usage || c.name}\n` +
          `• Category: ${c.category || "general"}` +
          (c.aliases?.length ? `\n• Alias: ${c.aliases.join(", ")}` : "")
      );
    }
    const lines = [`🤖 *${config.botName}* — Command List`, `Prefix: ${config.prefix}`, ""];
    for (const [cat, cmds] of listByCategory(commands)) {
      lines.push(`*${cat.toUpperCase()}*`);
      for (const cmd of cmds) {
        lines.push(`${config.prefix}${cmd.config.name} — ${cmd.config.description || ""}`);
      }
      lines.push("");
    }
    lines.push(`Details: ${config.prefix}help <command>`);
    return reply(lines.join("\n").trim());
  },
};
