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
    .catch((err) => { console.error(`[Supervisor] ${err?.stack || err}`); process.exit(1); });
}
