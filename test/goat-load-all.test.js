// GoatBot-Pro থেকে আনা সব scripts/cmds + scripts/events load হয় কিনা
// (onLoad চালানো হয় না — শুধু file load + config.name যাচাই)।
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadGoatDir } from "../bot/goatbot/loader.js";
// global.GoatBot ধরে নেওয়া command-গুলোর জন্য compat globals বসানো
import { GoatBotCompat } from "../bot/goatbot/index.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("সব GoatBot cmds/events load হয়", async () => {
  new GoatBotCompat({ dataDir: "/tmp/wpbot-loadtest-data", logger: { log() {}, warn() {} } });
  const cmds = await loadGoatDir(path.join(root, "scripts", "cmds"));
  const events = await loadGoatDir(path.join(root, "scripts", "events"));
  assert.deepEqual(cmds.errors, []);
  assert.deepEqual(events.errors, []);
  assert.ok(cmds.loaded.length >= 160, `cmds ${cmds.loaded.length}`);
  assert.ok(events.loaded.length >= 6, `events ${events.loaded.length}`);
});
