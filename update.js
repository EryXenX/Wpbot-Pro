// git clone করা থাকলে latest code টানে। session/data ছোঁয় না (gitignore-এ আছে)।
import { execSync } from "node:child_process";
import fs from "node:fs";
if (!fs.existsSync(".git")) {
  console.log("এটা git clone না — GitHub থেকে নতুন করে clone/download করো: https://github.com/EryXenX/Wpbot-Pro");
  process.exit(0);
}
execSync("git pull", { stdio: "inherit" });
execSync("npm install", { stdio: "inherit" });
console.log("✅ Update শেষ। Bot restart দাও: npm start");
