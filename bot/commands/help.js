import { listByCategory } from "../commandLoader.js";

export default {
  config: {
    name: "help",
    aliases: ["h"],
    category: "general",
    description: "সব command-এর list, বা একটা command-এর details",
    usage: "help [command]",
    role: 0,
  },
  async run({ args, commands, config, reply }) {
    if (args[0]) {
      const cmd = commands.get(args[0].toLowerCase());
      if (!cmd) return reply(`❌ "${args[0]}" নামে কোনো command নাই।`);
      const c = cmd.config;
      return reply(
        `📌 *${config.prefix}${c.name}*\n` +
          `• কাজ: ${c.description || "-"}\n` +
          `• ব্যবহার: ${config.prefix}${c.usage || c.name}\n` +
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
