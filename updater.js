// Checks GitHub for a new version (only reports it, does not update itself).
const res = await fetch("https://api.github.com/repos/EryXenX/Wpbot-Pro/commits/main", {
  headers: { "user-agent": "Wpbot-Pro-updater" },
}).catch(() => null);
if (!res?.ok) { console.log("Could not check for updates (network/GitHub)."); process.exit(0); }
const data = await res.json();
console.log(`Latest commit: ${data.sha?.slice(0, 7)} — ${data.commit?.message?.split("\n")[0] || ""}`);
console.log("To update: node update.js");
