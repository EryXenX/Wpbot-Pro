import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "add",
    category: "group",
    description: "Add a member to the group (admin only)",
    usage: "add 8801XXXXXXXXX",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ Give a number, e.g.: add 8801XXXXXXXXX");
    const res = await sock.groupParticipantsUpdate(chatJid, targets, "add");
    // status 200 = added, 403 = invite needed due to privacy, 409 = already in the group
    const lines = (res || []).map((r) => {
      const who = "@" + jidNumber(r.jid);
      if (r.status === "200") return `✅ ${who} added`;
      if (r.status === "409") return `ℹ️ ${who} is already in the group`;
      if (r.status === "403") return `⚠️ Could not add ${who} directly due to their privacy settings, send an invite link`;
      return `❌ ${who} was not added (status ${r.status})`;
    });
    return reply(lines.join("\n") || "❌ Could not add.");
  },
};
