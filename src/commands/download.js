// Download command — এখন placeholder। আসল downloader (yt-dlp / API) পরে বসবে,
// তখন শুধু এই ফাইলের run() বদলালেই হবে, বাকি bot অপরিবর্তিত থাকবে।

export default {
  config: {
    name: "download",
    aliases: ["dl"],
    category: "media",
    description: "Link থেকে video/audio download (শীঘ্রই আসছে)",
    usage: "download <link>",
    role: 0,
  },
  async run({ args, reply }) {
    const url = args[0] || "";
    if (!/^https?:\/\//i.test(url)) {
      return reply("❌ সঠিক link দাও, যেমন: download https://...");
    }
    return reply(
      "🚧 Download feature এখনো তৈরি হচ্ছে (placeholder)।\n" +
        `তোমার link: ${url}\n` +
        "আসল downloader যোগ হলেই এখান থেকে file আসবে।"
    );
  },
};
