import { resolveTargets } from "../../func/target.js";
import { jidNumber } from "../../func/utils.js";

export default {
  config: {
    name: "add",
    category: "group",
    description: "Group-এ member যোগ করা (admin only)",
    usage: "add 8801XXXXXXXXX",
    role: 1,
    groupOnly: true,
  },
  async run({ sock, msg, chatJid, args, reply }) {
    const targets = resolveTargets(msg, args);
    if (!targets.length) return reply("❌ নম্বর দাও, যেমন: add 8801XXXXXXXXX");
    const res = await sock.groupParticipantsUpdate(chatJid, targets, "add");
    // status 200 = যোগ হয়েছে, 403 = privacy-র কারণে invite লাগবে, 409 = আগেই আছে
    const lines = (res || []).map((r) => {
      const who = "@" + jidNumber(r.jid);
      if (r.status === "200") return `✅ ${who} যোগ হয়েছে`;
      if (r.status === "409") return `ℹ️ ${who} আগেই group-এ আছে`;
      if (r.status === "403") return `⚠️ ${who}-এর privacy setting-এর কারণে সরাসরি add করা যায়নি, invite link পাঠাও`;
      return `❌ ${who} add হয়নি (status ${r.status})`;
    });
    return reply(lines.join("\n") || "❌ Add করা যায়নি।");
  },
};
