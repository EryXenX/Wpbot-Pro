// Wpbot-Pro — built & maintained by EryXenX (Mohammad Akash).
// Entry point (npm start): runs index.js as a supervisor —
// restarts on crash/autoRestart/listen-error, stops on logout/ban (401/403).
// To run directly: node index.js (restart is then the host's responsibility).
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSupervisor } from "./func/supervisor.js";

export const author = "EryXenX";
export const project = "Wpbot-Pro";
export const basedOn = "GoatBot-Pro structure, WhatsApp (Baileys) engine";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.dirname(fileURLToPath(import.meta.url));
  runSupervisor({ args: [path.join(root, "index.js")] })
    .then((code) => process.exit(code))
    .catch((err) => { console.error("[supervisor]", err); process.exit(1); });
}
