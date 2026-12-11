const axios = require("axios");
const FormData = require("form-data");

const IMGBB_API_KEY = process.env.IMGBB_API_KEY || "a0bcf5603cef298e99236e6f0bab90b2";

async function attachmentToBuffer(att) {
  if (!att) throw new Error("no attachment");
  if (Buffer.isBuffer(att)) return att;
  if (att._wa) {
    const streams = await Promise.race([
      global.utils.getStreamsFromAttachment([att]),
      new Promise((_, rej) => setTimeout(() => rej(new Error("WhatsApp image download timed out")), 15000)),
    ]);
    const first = streams && streams[0];
    if (Buffer.isBuffer(first)) return first;
    if (first && typeof first.pipe === "function") {
      const chunks = [];
      for await (const chunk of first) chunks.push(chunk);
      return Buffer.concat(chunks);
    }
    throw new Error("could not download the replied image from WhatsApp");
  }
  if (att.url && /^https?:\/\//.test(att.url)) {
    const res = await axios.get(att.url, { responseType: "arraybuffer", timeout: 10000 });
    return Buffer.from(res.data);
  }
  throw new Error("replied image has no downloadable media");
}

module.exports = {
  config: {
    name: "imgbb",
    version: "2.1",
    author: "EryXenX",
    category: "tools",
    shortDescription: "Upload replied image to ImgBB and get link",
    longDescription: "Reply to an image with this command to upload it to ImgBB and receive a direct link.",
    guide: "{pn}imgbb (reply to an image)"
  },

  onStart: async function ({ api, event, message }) {
    const reply = async (body) => {
      try {
        if (message?.reply) return await message.reply(body);
      } catch (err) {
        console.error("ImgBB reply failed, retrying direct:", err?.message || err);
      }
      return api.sendMessage(body, event.threadID, event.messageID, { exempt: true });
    };
    console.log("ImgBB: command received, quoted attachments:", event.messageReply?.attachments?.length || 0, "own attachments:", event.attachments?.length || 0);
    try {
      const attachments = event.messageReply?.attachments?.length
        ? event.messageReply.attachments
        : event.attachments;
      if (!attachments || attachments.length === 0) {
        return reply("❌ Please reply to an image.");
      }
      const photo = attachments.find((a) => a.type === "photo") || attachments[0];
      if (photo.type !== "photo") {
        return reply("❌ Only photo attachments are supported.");
      }

      const imageBuffer = await attachmentToBuffer(photo);
      if (!imageBuffer?.length) throw new Error("downloaded image is empty");

      const form = new FormData();
      form.append("image", imageBuffer.toString("base64"));
      form.append("key", IMGBB_API_KEY);

      let uploadResponse;
      let lastErr;
      for (let i = 0; i < 2 && !uploadResponse; i++) {
        try {
          const retryForm = new FormData();
          retryForm.append("image", imageBuffer.toString("base64"));
          retryForm.append("key", IMGBB_API_KEY);
          uploadResponse = await axios.post("https://api.imgbb.com/1/upload", retryForm, {
            headers: retryForm.getHeaders(),
            timeout: 15000,
            maxBodyLength: Infinity,
            maxContentLength: Infinity
          });
        } catch (err) { lastErr = err; }
      }
      if (!uploadResponse) {
        try {
          const tf = new FormData();
          tf.append("file", imageBuffer, { filename: "image.jpg", contentType: "image/jpeg" });
          const tr = await axios.post("https://telegra.ph/upload", tf, { headers: tf.getHeaders(), timeout: 15000 });
          const src = Array.isArray(tr.data) && tr.data[0] && tr.data[0].src;
          if (src) return reply("https://telegra.ph" + src);
        } catch (_) {}
        throw lastErr || new Error("upload failed");
      }

      const result = uploadResponse.data;
      if (result?.success && result.data?.url) {
        return reply(result.data.url);
      }
      const reason = result?.error?.message || result?.status_txt || "unknown error";
      return reply(`❌ Upload failed: ${reason}`);
    } catch (error) {
      const reason = error?.response?.data?.error?.message || error?.message || String(error);
      console.error("ImgBB Error:", reason);
      return reply(`❌ ImgBB failed: ${reason}`).catch(() => {});
    }
  }
};
