// data/ ফোল্ডারের সবচেয়ে নতুন backup-*.json থেকে db.json + goatbot-data.json restore করে।
import fs from "node:fs";
import path from "node:path";
const dataDir = process.env.DATA_DIR || "./data";
const files = fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : [];
let restored = 0;
for (const target of ["db.json", "goatbot-data.json"]) {
  const backups = files.filter((f) => f.startsWith("backup-") && f.endsWith(`-${target}`)).sort();
  const legacy = target === "db.json" ? files.filter((f) => /^backup-.*\.json$/.test(f) && !f.endsWith("-goatbot-data.json")).sort() : [];
  const pick = backups.at(-1) || legacy.at(-1);
  if (pick) { fs.copyFileSync(path.join(dataDir, pick), path.join(dataDir, target)); console.log(`✅ ${pick} → ${target}`); restored++; }
}
if (!restored) console.log("কোনো backup পাওয়া গেল না:", dataDir);
else console.log("Bot restart দাও।");
