// Admin command-এর target বের করা: mention > reply করা message-এর sender > নম্বর arg।

import { getMentioned, getQuoted, toJid } from "./utils.js";

export function resolveTargets(msg, args) {
  const mentioned = getMentioned(msg);
  if (mentioned.length) return mentioned;
  const quoted = getQuoted(msg);
  if (quoted?.participant) return [quoted.participant];
  const numbers = (args || []).map(toJid).filter(Boolean);
  return numbers;
}
