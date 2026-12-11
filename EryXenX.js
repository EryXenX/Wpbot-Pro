// Wpbot-Pro — built & maintained by EryXenX (Mohammad Akash).
// Entry point (npm start): supervisor হিসেবে index.js চালায় —
// crash/autoRestart/listen-error-এ restart, logout/ban (401/403)-এ থামে।
// সরাসরি চালাতে চাইলে: node index.js (তখন restart host-এর দায়িত্ব)।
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
