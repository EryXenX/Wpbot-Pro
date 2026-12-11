const fs = require("fs");
const path = require("path");

const STORE_DIR = path.join(__dirname, "cache", "voiceclone");

function userKey(id) {
  return String(id || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
}
function samplePaths(id) {
  const key = userKey(id);
  return {
    audio: path.join(STORE_DIR, `${key}.audio`),
    meta: path.join(STORE_DIR, `${key}.json`)
  };
}
function readMeta(id) {
  try { return JSON.parse(fs.readFileSync(samplePaths(id).meta, "utf8")); } catch { return null; }
}
function writeMeta(id, meta) {
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.writeFileSync(samplePaths(id).meta, JSON.stringify(meta, null, 2));
}

async function streamToBuffer(stream) {
  if (Buffer.isBuffer(stream)) return stream;
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function attachmentToBuffer(att) {
  if (!att) throw new Error("no attachment");
  if (Buffer.isBuffer(att)) return att;
  if (att.path && fs.existsSync(att.path)) return fs.readFileSync(att.path);
  if (att._wa) {
    const streams = await Promise.race([
      global.utils.getStreamsFromAttachment([att]),
      new Promise((_, rej) => setTimeout(() => rej(new Error("voice download timed out")), 30000))
    ]);
    if (!streams || !streams.length) throw new Error("could not download the replied voice");
    return streamToBuffer(streams[0]);
  }
  if (att.url && /^https?:\/\//.test(att.url)) {
    const res = await fetch(att.url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`voice download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error("replied voice has no downloadable media on this platform yet");
}

function hfHeaders() {
  return process.env.HF_TOKEN ? { Authorization: `Bearer ${process.env.HF_TOKEN}` } : {};
}

async function cloneOnSpace(space, sampleBuffer, sampleName, text, refText) {
  const cfgRes = await fetch(`${space}/config`, { headers: hfHeaders(), signal: AbortSignal.timeout(30000) });
  if (!cfgRes.ok) throw new Error(`${space} config ${cfgRes.status}`);
  const cfg = await cfgRes.json();
  const deps = cfg.dependencies || [];
  const fnIndex = deps.findIndex((d) => d.backend_fn && ["clone", "generate", "predict"].includes(d.api_name));
  if (fnIndex < 0) throw new Error(`${space} has no clone API`);
  const byId = new Map((cfg.components || []).map((c) => [c.id, c]));

  const form = new FormData();
  form.append("files", new Blob([sampleBuffer], { type: "audio/mpeg" }), sampleName);
  const up = await fetch(`${space}/gradio_api/upload`, {
    method: "POST", body: form, headers: hfHeaders(), signal: AbortSignal.timeout(60000)
  });
  if (!up.ok) throw new Error(`${space} upload ${up.status}`);
  const uploaded = await up.json();
  const uploadedPath = Array.isArray(uploaded) ? uploaded[0] : uploaded.path;
  if (!uploadedPath) throw new Error(`${space} upload returned no file`);

  const data = (deps[fnIndex].inputs || []).map((id) => {
    const comp = byId.get(id) || {};
    const label = String(comp.props?.label || "").toLowerCase();
    if (comp.type === "audio") return { path: uploadedPath, meta: { _type: "gradio.FileData" } };
    if (comp.type === "checkbox") return false;
    if (label.includes("reference")) return refText || "";
    return text;
  });

  const session = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const join = await fetch(`${space}/gradio_api/queue/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...hfHeaders() },
    body: JSON.stringify({ data, fn_index: fnIndex, session_hash: session }),
    signal: AbortSignal.timeout(60000)
  });
  if (!join.ok) throw new Error(`${space} queue ${join.status}`);

  const res = await fetch(`${space}/gradio_api/queue/data?session_hash=${session}`, {
    headers: hfHeaders(), signal: AbortSignal.timeout(300000)
  });
  if (!res.ok || !res.body) throw new Error(`${space} stream ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let outputUrl = null;
  let failure = null;
  const parseLine = (line) => {
    if (!line.startsWith("data:")) return;
    let msg;
    try { msg = JSON.parse(line.slice(5).trim()); } catch { return; }
    if (msg.msg === "log" && /quota|exceeded/i.test(msg.log || "")) failure = "free GPU quota exceeded";
    if (msg.msg === "process_completed") {
      if (msg.success === false || msg.output?.error) {
        failure = /quota|exceeded/i.test(msg.output?.error || "") ? "free GPU quota exceeded" : (msg.output?.error || msg.title || "voice clone failed");
      } else {
        const items = msg.output?.data || [];
        const audio = items.find((i) => i && (i.url || i.path) && i.meta?._type === "gradio.FileData");
        if (audio) outputUrl = audio.url || `${space}/gradio_api/file=${audio.path}`;
        else if (!failure) failure = "no audio returned (free quota may be finished)";
      }
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) parseLine(line.trim());
    if (outputUrl) break;
  }
  if (!outputUrl && buffer.trim()) parseLine(buffer.trim());
  try { await reader.cancel(); } catch {}
  if (!outputUrl) throw new Error(failure || "voice clone returned no audio");

  const audioRes = await fetch(outputUrl, { headers: hfHeaders(), signal: AbortSignal.timeout(60000) });
  if (!audioRes.ok) throw new Error(`${space} audio download ${audioRes.status}`);
  return { buffer: Buffer.from(await audioRes.arrayBuffer()), ext: "wav" };
}

async function cloneWithHuggingFace(sampleBuffer, sampleName, text, refText) {
  const spaces = (process.env.VOICECLONE_HF_SPACES || [
    "https://tonyassi-voice-clone.hf.space",
    "https://joshuacse-voice-cloner-f5-tts.hf.space",
    "https://mrfakename-e2-f5-tts.hf.space"
  ].join(",")).split(",").map((x) => x.trim()).filter(Boolean);
  const errors = [];
  for (const space of spaces) {
    try {
      return await cloneOnSpace(space, sampleBuffer, sampleName, text, refText);
    } catch (e) {
      errors.push(`${space.replace("https://", "")}: ${e.message || e}`);
    }
  }
  throw new Error(`free voice clone unavailable (${errors.join(" | ")}). Set HF_TOKEN (free Hugging Face token) or ELEVENLABS_API_KEY for reliable cloning.`);
}

async function cloneWithElevenLabs(senderID, sampleBuffer, sampleName, text) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const meta = readMeta(senderID) || {};
  let voiceId = meta.elevenVoiceId;
  if (!voiceId) {
    const form = new FormData();
    form.append("name", `voiceclone-${userKey(senderID)}`);
    form.append("files", new Blob([sampleBuffer], { type: "audio/mpeg" }), sampleName);
    const res = await fetch("https://api.elevenlabs.io/v1/voices/add", {
      method: "POST", headers: { "xi-api-key": apiKey }, body: form,
      signal: AbortSignal.timeout(120000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.voice_id) {
      throw new Error(data?.detail?.message || data?.detail || `ElevenLabs voice create failed (${res.status})`);
    }
    voiceId = data.voice_id;
    writeMeta(senderID, { ...meta, elevenVoiceId: voiceId });
  }
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2" }),
    signal: AbortSignal.timeout(120000)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.detail?.message || data?.detail || `ElevenLabs TTS failed (${res.status})`);
  }
  return { buffer: Buffer.from(await res.arrayBuffer()), ext: "mp3" };
}

module.exports = {
  config: {
    name: "voiceclone",
    version: "1.0.0",
    author: "EryXenX",
    countDown: 10,
    role: 0,
    shortDescription: "Clone your own voice and speak any text",
    longDescription: "Reply to your own voice message to save a sample, then generate speech in your cloned voice. Only clone your own voice or a voice you have permission to use.",
    category: "media",
    guide: {
      en: "{pn} (reply to your voice message) - save your voice sample\n{pn} save <what you said in the voice> - save with transcript (better clone)\n{pn} <text> - speak text in your cloned voice\n{pn} status - check saved sample\n{pn} delete - delete saved sample"
    }
  },

  onStart: async function ({ api, event, args }) {
    const reply = (body) => api.sendMessage(body, event.threadID, event.messageID);
    try {
      const sub = (args[0] || "").toLowerCase();
      const paths = samplePaths(event.senderID);

      if (sub === "delete" || sub === "remove") {
        for (const p of [paths.audio, paths.meta]) { try { fs.unlinkSync(p); } catch {} }
        return reply("🗑️ Your saved voice sample has been deleted.");
      }
      if (sub === "status") {
        const meta = readMeta(event.senderID);
        if (!meta || !fs.existsSync(paths.audio)) {
          return reply("❌ No voice sample saved yet. Reply to your own voice message with /voiceclone to save one.");
        }
        return reply(`✅ Voice sample saved (${Math.round((meta.size || 0) / 1024)} KB). Use /voiceclone <text> to speak.`);
      }

      const replied = event.messageReply?.attachments || [];
      const own = event.attachments || [];
      const audioAtt = [...replied, ...own].find((a) => a && (a.type === "audio" || a.type === "file"));
      const wantsSave = !args.length || sub === "save";

      if (audioAtt && wantsSave) {
        const buffer = await attachmentToBuffer(audioAtt);
        if (!buffer.length) throw new Error("downloaded voice is empty");
        if (buffer.length < 5000) throw new Error("voice sample is too short, send a clear 6-30 second voice");
        if (buffer.length > 10 * 1024 * 1024) throw new Error("voice sample is too large (max 10 MB)");
        fs.mkdirSync(STORE_DIR, { recursive: true });
        fs.writeFileSync(paths.audio, buffer, { mode: 0o600 });
        const old = readMeta(event.senderID) || {};
        writeMeta(event.senderID, {
          size: buffer.length,
          mimetype: audioAtt.mimetype || null,
          savedAt: new Date().toISOString(),
          elevenVoiceId: null,
          refText: sub === "save" ? args.slice(1).join(" ").trim() : ""
        });
        void old;
        return reply("✅ Voice sample saved! Now use /voiceclone <text> and I will speak in your voice. 🎙️");
      }

      const text = (sub === "save" ? args.slice(1) : args).join(" ").trim();
      if (!text) {
        return reply("🎙️ Reply to your own voice message with /voiceclone to save your sample first.\nThen: /voiceclone <text>");
      }
      if (text.length > 300) return reply("❌ Text is too long (max 300 characters).");
      if (!fs.existsSync(paths.audio)) {
        return reply("❌ No voice sample saved yet. Reply to your own voice message with /voiceclone to save one.");
      }

      await reply("🎙️ Cloning your voice, wait a moment...");
      const sampleBuffer = fs.readFileSync(paths.audio);
      const sampleName = `sample-${userKey(event.senderID)}.mp3`;
      const result = process.env.ELEVENLABS_API_KEY
        ? await cloneWithElevenLabs(event.senderID, sampleBuffer, sampleName, text)
        : await cloneWithHuggingFace(sampleBuffer, sampleName, text, readMeta(event.senderID)?.refText || "");
      if (!result.buffer.length) throw new Error("generated audio is empty");

      const outPath = path.join(STORE_DIR, `out-${userKey(event.senderID)}-${Date.now()}.${result.ext}`);
      fs.mkdirSync(STORE_DIR, { recursive: true });
      fs.writeFileSync(outPath, result.buffer);
      try {
        await api.sendMessage({ attachment: fs.createReadStream(outPath) }, event.threadID, event.messageID);
      } finally {
        try { fs.unlinkSync(outPath); } catch {}
      }
    } catch (error) {
      console.error("voiceclone error:", error);
      return reply(`❌ Voice clone failed: ${error.message || error}`).catch(() => {});
    }
  }
};
