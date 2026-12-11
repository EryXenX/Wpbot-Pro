// GoatBot groupname-এর WhatsApp equivalent: group-এর নাম বদলায়
// (groupUpdateSubject)। Group admin only (role 1); bot admin না হলে
// বা নাম বেশি লম্বা হলে WhatsApp reject করে — message-এ জানানো হয়।

const MAX_SUBJECT = 100; // WhatsApp group subject limit

export default {
  config: {
    name: "groupname",
    aliases: ["setgroupname", "gcname"],
    category: "group",
    description: "Group-এর নাম বদলানো (admin only)",
    usage: "groupname <নতুন নাম>",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    const name = args.join(" ").trim();
    if (!name) return reply("❌ নতুন নাম দাও। যেমন: groupname আমাদের আড্ডা");
    if (name.length > MAX_SUBJECT)
      return reply(`❌ Group-এর নাম সর্বোচ্চ ${MAX_SUBJECT} অক্ষর হতে পারে (তুমি দিয়েছো ${name.length})।`);
    try {
      await sock.groupUpdateSubject(chatJid, name);
    } catch {
      return reply("❌ Group-এর নাম বদলানো যায়নি — bot group admin কিনা দেখো।");
    }
    return reply(`✅ Group-এর নাম এখন: ${name}`);
  },
};
