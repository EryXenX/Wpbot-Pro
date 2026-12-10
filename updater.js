// নতুন version আছে কিনা GitHub-এ check করে (শুধু জানায়, নিজে update করে না)।
const res = await fetch("https://api.github.com/repos/EryXenX/Wpbot-Pro/commits/main", {
  headers: { "user-agent": "Wpbot-Pro-updater" },
}).catch(() => null);
if (!res?.ok) { console.log("Update check করা গেল না (network/GitHub)।"); process.exit(0); }
const data = await res.json();
console.log(`Latest commit: ${data.sha?.slice(0, 7)} — ${data.commit?.message?.split("\n")[0] || ""}`);
console.log("Update করতে: node update.js");
