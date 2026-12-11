// Supervisor — WhatsApp equivalent of GoatBot-Pro's child-spawn/restart system.
// Self-written. EryXenX.js runs index.js through this (npm start).
//
// Exit-code contract (index.js follows it):
//   0   restart requested (autoRestart timer/cron) — supervisor restarts it
//   79  listen error, process restart wanted (autoRestartWhenListenError)
//   78  fatal — logged out/banned (401/403) or pid-lock; restarting makes the ban
//       permanent / double-instance, so supervisor stops
//   other non-zero / signal = crash — restart with backoff within restart budget
import { spawn } from "node:child_process";

export const EXIT_RESTART = 0;
export const EXIT_FATAL = 78;
export const EXIT_LISTEN_RESTART = 79;

export const DEFAULTS = {
  maxRestarts: 5, // max crash-restarts within windowMs
  windowMs: 10 * 60 * 1000,
  baseDelayMs: 3000,
  maxDelayMs: 60000,
  stableMs: 60000, // if child lives this long, crash budget resets
};

// Pure decision: whether to restart, and after what delay.
// crashTimes = timestamps of previous crash-restarts (outside window dropped)
export function decideRestart({ code, signal = null, crashTimes = [], now = Date.now(), ranMs = 0, stopping = false, opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  if (stopping) return { restart: false, reason: "stopping", crashTimes };
  if (code === EXIT_FATAL) return { restart: false, reason: "fatal", crashTimes };
  // planned restart doesn't consume budget
  if (code === EXIT_RESTART || code === EXIT_LISTEN_RESTART)
    return { restart: true, reason: code === EXIT_RESTART ? "autoRestart" : "listenError", delayMs: o.baseDelayMs, crashTimes: [] };
  // crash (died with non-zero code or signal)
  const recent = ranMs >= o.stableMs ? [] : crashTimes.filter((t) => now - t < o.windowMs);
  if (recent.length >= o.maxRestarts)
    return { restart: false, reason: "budget", crashTimes: recent };
  const delayMs = Math.min(o.baseDelayMs * 2 ** recent.length, o.maxDelayMs);
  return { restart: true, reason: signal ? `signal:${signal}` : `crash:${code}`, delayMs, crashTimes: [...recent, now] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs child and restarts per exit; returns final exit code.
// spawnFn/sleepFn/nowFn injectable for tests (no real WhatsApp login needed).
export async function runSupervisor({
  command = process.execPath,
  args = ["index.js"],
  spawnFn = spawn,
  sleepFn = sleep,
  nowFn = Date.now,
  log = console.log,
  opts = {},
  signals = ["SIGINT", "SIGTERM"],
} = {}) {
  let crashTimes = [];
  let child = null;
  let stopping = false;
  const onSignal = (sig) => {
    stopping = true;
    child?.kill?.(sig);
  };
  const handlers = signals.map((sig) => {
    const h = () => onSignal(sig);
    process.on(sig, h);
    return [sig, h];
  });
  try {
    for (;;) {
      const startedAt = nowFn();
      child = spawnFn(command, args, { stdio: "inherit" });
      const { code, signal } = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        child.on("exit", (c, s) => finish({ code: c, signal: s }));
        child.on("error", (err) => { log(`[supervisor] spawn error: ${err.message}`); finish({ code: 1, signal: null }); });
      });
      const decision = decideRestart({
        code, signal, crashTimes, now: nowFn(), ranMs: nowFn() - startedAt, stopping, opts,
      });
      crashTimes = decision.crashTimes;
      if (!decision.restart) {
        if (decision.reason === "fatal") log("[supervisor] fatal exit (logout/ban/pid-lock) — will not restart");
        else if (decision.reason === "budget") log("[supervisor] crash restart budget exhausted — bot stopped, check log");
        return code ?? 1;
      }
      log(`[supervisor] restart (${decision.reason}) in ${Math.round(decision.delayMs / 1000)}s…`);
      await sleepFn(decision.delayMs);
      if (stopping) return code ?? 0;
    }
  } finally {
    for (const [sig, h] of handlers) process.off(sig, h);
  }
}
