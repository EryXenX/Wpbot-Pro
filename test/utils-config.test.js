import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as u from "../func/goat-utils.js";
import { GoatBotCompat } from "../bot/goatbot/index.js";

test("goat-utils: getTime timezone, convertTime, tones, url, ignore parse", () => {
  const d = new Date("2026-12-11T00:30:00Z"); // Dhaka 06:30
  assert.equal(u.getTime("DD/MM/YYYY HH:mm:ss", "Asia/Dhaka", d), "11/12/2026 06:30:00");
  assert.equal(u.convertTime(90061000), "1d 1h 1m 1s");
  assert.equal(u.convertTime(0), "0s");
  assert.equal(u.removeVietnameseTones("Đà Nẵng"), "Da Nang");
  assert.equal(u.isURL("https://example.com"), true);
  assert.equal(u.isURL("not a url"), false);
  assert.deepEqual([...u.parseIgnoreList("a.js, B ,")], ["a", "b"]);
  assert.equal(u.randomString(12).length, 12);
  assert.equal(u.shouldLog({ disableAll: true, message: true }, "message"), false);
  assert.equal(u.shouldLog({ message: false }, "message"), false);
  assert.equal(u.shouldLog({}, "event"), true);
});

test("getStreamFromURL: mock fetch stream + HTTP error", async () => {
  const okFetch = async () => new Response("hello");
  const stream = await u.getStreamFromURL("https://x.test/a", null, okFetch);
  let text = "";
  for await (const chunk of stream) text += chunk;
  assert.equal(text, "hello");
  await assert.rejects(
    u.getStreamFromURL("https://x.test/b", null, async () => new Response("no", { status: 404 })),
    /HTTP 404/
  );
});

test("ignoreCmds/ignoreEvents + reload-এ deleted command থাকে না", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wpbot-"));
  const cmds = path.join(tmp, "cmds"), events = path.join(tmp, "events");
  fs.mkdirSync(cmds); fs.mkdirSync(events);
  const mk = (dir, file, name) => fs.writeFileSync(path.join(dir, file),
    `module.exports={config:{name:"${name}"},onStart:async()=>{}};`);
  mk(cmds, "keep.js", "keep"); mk(cmds, "skipme.js", "skipme"); mk(cmds, "other.js", "blockedname");
  mk(events, "ev.js", "ev");
  const goat = new GoatBotCompat({
    dataDir: tmp, cmdsDir: cmds, eventsDir: events,
    logger: { log() {}, warn() {} }, ignoreCmds: "skipme.js, blockedname", ignoreEvents: ["ev"],
  });
  await goat.load();
  assert.deepEqual([...goat.commands.keys()], ["keep"]);
  assert.equal(goat.eventCommands.size, 0);
  assert.equal(typeof global.utils.getTime, "function");
  assert.match(global.utils.getTime("DD/MM/YYYY"), /^\d{2}\/\d{2}\/\d{4}$/);
  fs.unlinkSync(path.join(cmds, "keep.js"));
  await goat.load();
  assert.equal(goat.commands.size, 0);
});

test("languages ar/hi/tl/vi: en-এর সব key + placeholder parity, traversal fallback", async () => {
  const { loadLang, getLangFor, availableLanguages, normalizeLangCode } = await import("../func/lang.js");
  const en = loadLang("en");
  assert.deepEqual(availableLanguages(), ["ar", "bn", "en", "hi", "tl", "vi"]);
  for (const code of ["ar", "bn", "hi", "tl", "vi"]) {
    const data = loadLang(code);
    assert.deepEqual(Object.keys(data).sort(), Object.keys(en).sort(), code);
    for (const [k, v] of Object.entries(en)) {
      const ph = (s) => (s.match(/%\d/g) || []).sort();
      assert.deepEqual(ph(data[k]), ph(v), `${code} ${k}`);
    }
    assert.match(getLangFor(code, "handler.cooldown", 5), /5/);
    assert.ok(!getLangFor(code, "handler.cooldown", 5).includes("%1"));
  }
  // setlang drop-in file-existence check-এর জন্য ফাইল থাকা জরুরি
  for (const code of ["ar", "hi", "tl", "vi"])
    assert.ok(fs.existsSync(new URL(`../languages/${code}.lang`, import.meta.url)), code);
  assert.equal(normalizeLangCode("../../config"), null);
  assert.equal(normalizeLangCode("EN"), "en");
  assert.deepEqual(loadLang("../config"), {});
  assert.equal(getLangFor("../../etc/passwd", "handler.cooldown", 3), getLangFor("en", "handler.cooldown", 3));
});
