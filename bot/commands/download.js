// Download command — placeholder for now. The real downloader (yt-dlp / API) will be added later,
// then only this file's run() needs to change, the rest of the bot stays untouched.

export default {
  config: {
    name: "download",
    aliases: ["dl"],
    category: "media",
    description: "Download video/audio from a link (coming soon)",
    usage: "download <link>",
    role: 0,
  },
  async run({ args, reply }) {
    const url = args[0] || "";
    if (!/^https?:\/\//i.test(url)) {
      return reply("❌ Give a valid link, e.g.: download https://...");
    }
    return reply(
      "🚧 The download feature is still being built (placeholder).\n" +
        `Your link: ${url}\n` +
        "Once the real downloader is added, the file will come from here."
    );
  },
};
