// Pulls the latest code if this is a git clone. Does not touch session/data (gitignored).
import { execSync } from "node:child_process";
import fs from "node:fs";
if (!fs.existsSync(".git")) {
  console.log("This is not a git clone — clone/download it fresh from GitHub: https://github.com/EryXenX/Wpbot-Pro");
  process.exit(0);
}
execSync("git pull", { stdio: "inherit" });
execSync("npm install", { stdio: "inherit" });
console.log("✅ Update done. Restart the bot: npm start");
