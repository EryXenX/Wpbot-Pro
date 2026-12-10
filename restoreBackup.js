// data/ ফোল্ডারের সবচেয়ে নতুন backup-*.json থেকে db.json restore করে।
import fs from "node:fs";
import path from "node:path";
const dataDir = process.env.DATA_DIR || "./data";
const backups = fs.existsSync(dataDir)
  ? fs.readdirSync(dataDir).filter((f) => /^backup-.*\.json$/.test(f)).sort()
  : [];
if (!backups.length) { console.log("কোনো backup পাওয়া গেল না:", dataDir); process.exit(0); }
const latest = backups[backups.length - 1];
fs.copyFileSync(path.join(dataDir, latest), path.join(dataDir, "db.json"));
console.log(`✅ Restore হয়েছে: ${latest} → db.json (bot restart দাও)`);
