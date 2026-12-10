// bot/commands/ ফোল্ডারের প্রতিটা .js ফাইল auto-load হয় — GoatBot-এর cmds-এর মতো।
// নতুন command যোগ করতে ওই ফোল্ডারে একটা ফাইল রাখলেই হবে, এখানে edit লাগবে না।

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const commandsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "commands");

export async function loadCommands(dir = commandsDir) {
  const commands = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    const cmd = mod.default;
    if (!cmd?.config?.name || typeof cmd.run !== "function") {
      console.warn(`[commands] ${file} skip — config.name / run() নাই`);
      continue;
    }
    commands.set(cmd.config.name.toLowerCase(), cmd);
    for (const alias of cmd.config.aliases || []) {
      commands.set(alias.toLowerCase(), cmd);
    }
  }
  return commands;
}

// help/menu-এর জন্য category অনুযায়ী সাজানো list (alias বাদে আসল নামগুলো)
export function listByCategory(commands) {
  const seen = new Set();
  const byCategory = new Map();
  for (const cmd of commands.values()) {
    if (seen.has(cmd.config.name)) continue;
    seen.add(cmd.config.name);
    const cat = cmd.config.category || "general";
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(cmd);
  }
  return byCategory;
}
