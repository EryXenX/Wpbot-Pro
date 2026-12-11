// Extract admin command target: mention > replied message sender > number arg.

import { getMentioned, getQuoted, toJid } from "./utils.js";

export function resolveTargets(msg, args) {
  const mentioned = getMentioned(msg);
  if (mentioned.length) return mentioned;
  const quoted = getQuoted(msg);
  if (quoted?.participant) return [quoted.participant];
  const numbers = (args || []).map(toJid).filter(Boolean);
  return numbers;
}
