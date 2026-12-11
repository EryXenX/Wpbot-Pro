// GoatBot out-এর WhatsApp equivalent: bot group ছেড়ে যাবে (groupLeave)।
// ভুল করে চালু হওয়া ঠেকাতে `out confirm` লাগবে, group admin only।

export default {
  config: {
    name: "out",
    aliases: ["leave"],
    category: "group",
    description: "Bot group ছেড়ে যাবে (admin only, confirm লাগবে)",
    usage: "out confirm",
    role: 1,
    groupOnly: true,
    nativeOverride: true,
  },
  async run({ sock, chatJid, args, reply }) {
    if ((args[0] || "").toLowerCase() !== "confirm")
      return reply("⚠️ সত্যিই bot-কে এই group থেকে বের করতে চাইলে লিখো: out confirm");
    // leave-এর পর আর message পাঠানো যাবে না — আগে বিদায়, তারপর leave
    await reply("👋 ঠিক আছে, bot এই group ছেড়ে যাচ্ছে।");
    await sock.groupLeave(chatJid);
  },
};
