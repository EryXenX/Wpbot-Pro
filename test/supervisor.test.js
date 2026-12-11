import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { decideRestart, runSupervisor, EXIT_FATAL, EXIT_LISTEN_RESTART } from "../func/supervisor.js";

test("decideRestart: fatal stops, planned restart does not consume budget", () => {
  assert.equal(decideRestart({ code: EXIT_FATAL }).restart, false);
  assert.equal(decideRestart({ code: 0, crashTimes: [1, 2, 3] }).restart, true);
  assert.deepEqual(decideRestart({ code: 0, crashTimes: [1, 2, 3] }).crashTimes, []);
  assert.equal(decideRestart({ code: EXIT_LISTEN_RESTART }).reason, "listenError");
  assert.equal(decideRestart({ code: 1, stopping: true }).restart, false);
});

test("decideRestart: crash backoff grows, stops when budget exhausted, resets on stable run", () => {
  const now = 1_000_000;
  const first = decideRestart({ code: 1, crashTimes: [], now });
  assert.equal(first.delayMs, 3000);
  const second = decideRestart({ code: 1, crashTimes: first.crashTimes, now: now + 1000 });
  assert.equal(second.delayMs, 6000);
  const full = Array.from({ length: 5 }, (_, i) => now - i * 1000);
  assert.equal(decideRestart({ code: 1, crashTimes: full, now }).reason, "budget");

  assert.equal(decideRestart({ code: 1, crashTimes: full, now, ranMs: 61000 }).restart, true);

  assert.equal(decideRestart({ code: 1, crashTimes: [now - 11 * 60 * 1000], now }).delayMs, 3000);
});

function fakeSpawn(codes, counter) {
  return () => {
    const child = new EventEmitter();
    child.kill = () => {};
    const code = codes[counter.n++];
    queueMicrotask(() => child.emit("exit", code, null));
    return child;
  };
}

test("runSupervisor: stops on fatal after crash+autoRestart", async () => {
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

test("runSupervisor: repeated crashes stop when budget is exhausted", async () => {
  const counter = { n: 0 };
  const code = await runSupervisor({
    spawnFn: fakeSpawn(Array(20).fill(1), counter),
    sleepFn: async () => {},
    log: () => {},
    signals: [],
    opts: { maxRestarts: 2 },
  });
  assert.equal(code, 1);
  assert.equal(counter.n, 3);
});

test("importing EryXenX.js does not spawn the supervisor, credit export present", async () => {
  const mod = await import("../EryXenX.js");
  assert.equal(mod.author, "EryXenX");
  assert.equal(mod.project, "Wpbot-Pro");
});
