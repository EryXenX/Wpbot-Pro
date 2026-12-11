// Quoted (reply) message-এর attachment + wrapper message unwrap test।
// আগে messageReply.attachments সবসময় [] ছিল, তাই drop-in command
// quoted ছবি/video download করতে পারত না।
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoatBotCompat } from "../bot/goatbot/index.js";
import { getText, getQuoted, getMentioned, extractAttachments } from "../func/utils.js";

const GROUP = "120363000000000000@g.us";
const USER = "8801222222222";
const BOT = "8801000000000";

function goat() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wpbot-quoted-"));
  return new GoatBotCompat({
    sock: { user: { id: `${BOT}:1@s.whatsapp.net` } },
    dataDir: tmp, cmdsDir: tmp, eventsDir: tmp,
    logger: { log() {}, warn() {} },
  });
}

test("messageReply: quoted image attachment _wa সহ, caption body", () => {
  const g = goat();
  const event = g.toEvent({
    key: { remoteJid: GROUP, participant: `${USER}@s.whatsapp.net`, id: "M1", fromMe: false },
    pushName: "U",
    messageTimestamp: 1700000000,
    message: {
      extendedTextMessage: {
        text: "/sticker",
        contextInfo: {
          stanzaId: "Q1",
          participant: `${USER}@s.whatsapp.net`,
          quotedMessage: {
            imageMessage: { caption: "hi pic", mimetype: "image/jpeg", mediaKey: "k" },
          },
        },
      },
    },
  });
  assert.equal(event.type, "message_reply");
  assert.equal(event.messageReply.body, "hi pic");
  assert.equal(event.messageReply.attachments.length, 1);
  const att = event.messageReply.attachments[0];
  assert.equal(att.type, "photo");
  assert.equal(att.ID, "Q1");
  assert.equal(att.mimetype, "image/jpeg");
  // downloadMediaMessage-এর জন্য synthetic raw message ঠিক আছে কিনা
  assert.equal(att._wa.key.id, "Q1");
  assert.equal(att._wa.key.remoteJid, GROUP);
  assert.equal(att._wa.key.fromMe, false);
  assert.ok(att._wa.message.imageMessage);
});

test("messageReply: quoted document filename + bot-এর নিজের message-এ fromMe", () => {
  const g = goat();
  const event = g.toEvent({
    key: { remoteJid: GROUP, participant: `${USER}@s.whatsapp.net`, id: "M2", fromMe: false },
    message: {
      extendedTextMessage: {
        text: "ok",
        contextInfo: {
          stanzaId: "Q2",
          participant: `${BOT}@s.whatsapp.net`,
          quotedMessage: {
            documentMessage: { fileName: "a.pdf", mimetype: "application/pdf", caption: "doc" },
          },
        },
      },
    },
  });
  const att = event.messageReply.attachments[0];
  assert.equal(att.type, "file");
  assert.equal(att.filename, "a.pdf");
  assert.equal(att._wa.key.fromMe, true);
  assert.equal(event.messageReply.body, "doc");
});

test("getQuoted/getMentioned: document/audio contextInfo + ephemeral wrapper", () => {
  const msg = {
    message: {
      ephemeralMessage: {
        message: {
          documentMessage: {
            caption: "/x @8801",
            contextInfo: {
              stanzaId: "Q3",
              participant: `${USER}@s.whatsapp.net`,
              mentionedJid: [`${BOT}@s.whatsapp.net`],
              quotedMessage: { conversation: "old" },
            },
          },
        },
      },
    },
  };
  assert.equal(getText(msg), "/x @8801");
  assert.equal(getQuoted(msg).stanzaId, "Q3");
  assert.deepEqual(getMentioned(msg), [`${BOT}@s.whatsapp.net`]);
});

test("extractAttachments: viewOnce video + নিজের message attachment", () => {
  const wa = { key: { id: "M3" }, message: {} };
  const atts = extractAttachments(
    { viewOnceMessageV2: { message: { videoMessage: { mimetype: "video/mp4", caption: "v" } } } },
    { id: "M3", waMessage: wa },
  );
  assert.equal(atts.length, 1);
  assert.equal(atts[0].type, "video");
  assert.equal(atts[0].caption, "v");
  assert.equal(atts[0]._wa, wa);
  assert.deepEqual(extractAttachments({ conversation: "hi" }), []);
});
