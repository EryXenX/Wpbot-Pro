import { sendQuotedSafe } from "../../func/utils.js";
const MAX_MESSAGE_LENGTH = 3500;
const HELP_GIFS = [
  "https://i.imgur.com/Xw6JTfn.mp4",
  "https://i.imgur.com/mW0yjZb.mp4",
  "https://i.imgur.com/KQBcxOV.mp4",
];

function textOf(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") return value.en || value.vi || Object.values(value).find((v) => typeof v === "string") || "";
  return String(value);
}

function aliasesOf(config) {
  return [...new Set([...(config?.aliases || []), ...(config?.alias || [])].map((a) => String(a).toLowerCase()))];
}

export function mergeCommands(commands, goat) {
  const merged = new Map();
  const add = (config, source) => {
    if (!config?.name) return;
    const name = String(config.name).toLowerCase();
    const key = name === "menu" ? "help" : name;
    const entry = merged.get(key) || { name: key, aliases: new Set(), sources: new Set() };
    entry.sources.add(source);
    for (const alias of aliasesOf(config)) entry.aliases.add(alias);
    if (name === "menu") entry.aliases.add("menu");
    if (source === "script" || !entry.config) entry.config = config;
    if (source === "native") entry.nativeConfig = config;
    merged.set(key, entry);
  };
  for (const cmd of new Set(commands?.values() || [])) add(cmd.config, "native");
  for (const mod of new Set(goat?.commands?.values() || [])) add(mod.config, "script");
  for (const entry of merged.values()) {
    entry.aliases.delete(entry.name);
    const script = entry.config;
    const native = entry.nativeConfig;
    entry.category = String(script?.category || native?.category || "others").toLowerCase();
    entry.description = textOf(
      (native?.nativeOverride && native.description) ||
        script?.longDescription ||
        script?.shortDescription ||
        script?.description ||
        native?.description
    );
    entry.guide = textOf(script?.guide) || native?.usage || entry.name;
    entry.author = script?.author || native?.author || "EryXenX";
    entry.version = script?.version || native?.version || "1.0";
  }
  return merged;
}

function chunkLines(lines) {
  const chunks = [];
  let current = "";
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length > MAX_MESSAGE_LENGTH && current) {
      chunks.push(current);
      current = line;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export default {
  config: {
    name: "help",
    aliases: ["menu", "commands"],
    category: "system",
    description: "Show all commands",
    usage: "help [command name]",
    role: 0,
    nativeOverride: true,
  },
  async run({ args, commands, config, reply, goat, sock, chatJid, msg }) {
    const all = mergeCommands(commands, goat);
    const prefix = config.prefix;
    if (args[0]) {
      const query = String(args[0]).toLowerCase().replace(new RegExp(`^\\${prefix}`), "");
      const entry = all.get(query) || [...all.values()].find((item) => item.aliases.has(query));
      if (!entry) return reply(`❌ Command '${query}' not found!\n➤ Try ${prefix}help to see full list`);
      const usage = entry.guide
        .replaceAll("{pn}", `${prefix}${entry.name}`)
        .replaceAll("{p}", prefix)
        .replaceAll("{n}", entry.name);
      return reply(
        [
          "┏━━━━━━━━━━━━━┓",
          " 🧩 CMD INFO",
          "┗━━━━━━━━━━━━━┛",
          ` ✦ Name     : ${entry.name}`,
          ` ✦ Aliases  : ${[...entry.aliases].sort().join(", ") || "None"}`,
          ` ✦ Category : ${entry.category.toUpperCase()}`,
          ` ✦ Version  : v${entry.version}`,
          ` ✦ Author   : ${entry.author}`,
          ` ✦ Usage    : ${usage.startsWith(prefix) ? usage : prefix + usage}`,
          "━━━━━━━━━━━━━━━",
          ` 📝 ${entry.description || "No description"}`,
        ].join("\n")
      );
    }
    const categories = new Map();
    for (const entry of all.values()) {
      if (!categories.has(entry.category)) categories.set(entry.category, []);
      categories.get(entry.category).push(entry.name);
    }
    const nativeCount = new Set([...(commands?.values() || [])].map((c) => c.config.name.toLowerCase())).size;
    const scriptCount = new Set([...(goat?.commands?.values() || [])].map((c) => c.config.name.toLowerCase())).size;
    const lines = [
      "╭─ COMMANDS MENU",
      `├ Prefix : ${prefix}`,
      `├ Total  : ${all.size} unique commands (${nativeCount} native + ${scriptCount} scripts)`,
      "├ Author : EryXenX",
    ];
    for (const category of [...categories.keys()].sort()) {
      const names = categories.get(category).sort();
      lines.push("", `┌─ ${category.toUpperCase()} (${names.length}) ─┐`);
      for (const name of names) lines.push(`│ ⎙ ${prefix}${name}`);
      lines.push("└─────────────┘");
    }
    lines.push("", `╰─ Use: ${prefix}help <command>`);
    try {
      const gif = HELP_GIFS[Math.floor(Math.random() * HELP_GIFS.length)];
      await Promise.race([
        sendQuotedSafe(sock, chatJid, { video: { url: gif }, gifPlayback: true, caption: "╭─ COMMANDS MENU" }, msg),
        new Promise((_, rej) => setTimeout(() => rej(new Error("gif timeout")), 10000)),
      ]);
    } catch {}
    for (const chunk of chunkLines(lines)) await reply(chunk);
  },
};
