// Supervisor: exit-code contract, crash budget/backoff, fake child দিয়ে
// runSupervisor loop (আসল WhatsApp login চালানো হয় না)।
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { decideRestart, runSupervisor, EXIT_FATAL, EXIT_LISTEN_RESTART } from "../func/supervisor.js";

test("decideRestart: fatal থামে, পরিকল্পিত restart budget খায় না", () => {
  assert.equal(decideRestart({ code: EXIT_FATAL }).restart, false);
  assert.equal(decideRestart({ code: 0, crashTimes: [1, 2, 3] }).restart, true);
  assert.deepEqual(decideRestart({ code: 0, crashTimes: [1, 2, 3] }).crashTimes, []);
  assert.equal(decideRestart({ code: EXIT_LISTEN_RESTART }).reason, "listenError");
  assert.equal(decideRestart({ code: 1, stopping: true }).restart, false);
});

test("decideRestart: crash backoff বাড়ে, budget শেষে থামে, stable run-এ reset", () => {
  const now = 1_000_000;
  const first = decideRestart({ code: 1, crashTimes: [], now });
  assert.equal(first.delayMs, 3000);
  const second = decideRestart({ code: 1, crashTimes: first.crashTimes, now: now + 1000 });
  assert.equal(second.delayMs, 6000);
  const full = Array.from({ length: 5 }, (_, i) => now - i * 1000);
  assert.equal(decideRestart({ code: 1, crashTimes: full, now }).reason, "budget");
  // child 60s+ বেঁচে থাকলে পুরনো crash budget reset
  assert.equal(decideRestart({ code: 1, crashTimes: full, now, ranMs: 61000 }).restart, true);
  // window-এর বাইরের crash ধরা হয় না
  assert.equal(decideRestart({ code: 1, crashTimes: [now - 11 * 60 * 1000], now }).delayMs, 3000);
});

// fake child: দেওয়া exit code-গুলো পরপর দেয়
function fakeSpawn(codes, counter) {
  return () => {
    const child = new EventEmitter();
    child.kill = () => {};
    const code = codes[counter.n++];
    queueMicrotask(() => child.emit("exit", code, null));
    return child;
  };
}

test("runSupervisor: crash+autoRestart-এর পর fatal-এ থামে", async () => {
  const counter = { n: 0 };
  const sleeps = [];
  const code = await runSupervisor({
    spawnFn: fakeSpawn([1, 0, EXIT_LISTEN_RESTART, EXIT_FATAL], counter),
    sleepFn: async (ms) => sleeps.push(ms),
    log: () => {},
    signals: [],
  });
  assert.equal(code, EXIT_FATAL);
  assert.equal(counter.n, 4);
  assert.equal(sleeps.length, 3);
});

test("runSupervisor: বারবার crash করলে budget শেষে থামে", async () => {
  const counter = { n: 0 };
  const code = await runSupervisor({
    spawnFn: fakeSpawn(Array(20).fill(1), counter),
    sleepFn: async () => {},
    log: () => {},
    signals: [],
    opts: { maxRestarts: 2 },
  });
  assert.equal(code, 1);
  assert.equal(counter.n, 3); // প্রথম run + 2 restart, তারপর budget শেষ
});

test("EryXenX.js import করলে supervisor spawn হয় না, credit export থাকে", async () => {
  const mod = await import("../EryXenX.js");
  assert.equal(mod.author, "EryXenX");
  assert.equal(mod.project, "Wpbot-Pro");
});
