import { listByCategory } from "../commandLoader.js";

export default {
  config: {
    name: "help",
    aliases: ["h"],
    category: "general",
    description: "List of all commands, or details of one command",
    usage: "help [command]",
    role: 0,
    nativeOverride: true,
  },
  async run({ args, commands, config, reply, goat }) {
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
    const scriptNames = [...new Set([...(goat?.commands?.values() || [])].map((m) => m.config.name))].sort();
    if (scriptNames.length) {
      lines.push(`*ALL COMMANDS (${scriptNames.length})*`);
      for (let i = 0; i < scriptNames.length; i += 6)
        lines.push(scriptNames.slice(i, i + 6).map((n) => `${config.prefix}${n}`).join("  "));
      lines.push("");
    }
    lines.push(`Details: ${config.prefix}help <command>`);
    return reply(lines.join("\n").trim());
  },
};
