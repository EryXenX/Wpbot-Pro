import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as u from "../func/goat-utils.js";
import { GoatBotCompat } from "../bot/goatbot/index.js";
import { makeApi } from "../bot/goatbot/api.js";

test("goat-utils: findUid/getExtFromUrl/removeHomeDir/log/loading", async () => {
  assert.equal(await u.findUid("+880 1712-345678"), "8801712345678");
  assert.equal(await u.findUid("https://wa.me/8801712345678"), "8801712345678");
  assert.equal(await u.findUid("@8801712345678"), "8801712345678");
  assert.equal(await u.findUid("8801712345678@s.whatsapp.net"), "8801712345678");
  assert.equal(await u.findUid("hello"), null);
  assert.equal(u.getExtFromUrl("https://x.test/a/Photo.JPG?w=1"), "jpg");
  assert.equal(u.getExtFromUrl("https://x.test/noext"), "");
  assert.ok(!u.removeHomeDir(`${process.cwd()}/bot/x.js`).includes(process.cwd()));
  const lines = [];
  const log = u.makeLog({ log: (...a) => lines.push(a.join(" ")) });
  log("a"); log.dev("b"); log.success("c");
  assert.equal(lines.length, 3);
  assert.equal(typeof u.loading.info, "function");
});

test("uploadImgbb: key ছাড়া error, mock fetch-এ data.image.url; মৃত service স্পষ্ট error", async () => {
  await assert.rejects(u.uploadImgbb("https://x.test/a.jpg", "url", { apiKey: "" }), /IMGBB_API_KEY/);
  const fetchFn = async (url, opts) => {
    assert.match(url, /api\.imgbb\.com/);
    assert.ok(opts.body instanceof FormData);
    return new Response(JSON.stringify({ data: { image: { url: "https://i.test/a.jpg" } } }));
  };
  const data = await u.uploadImgbb("https://x.test/a.jpg", "url", { apiKey: "k", fetchFn });
  assert.equal(data.image.url, "https://i.test/a.jpg");
  await assert.rejects(u.uploadZippyshare(), /Zippyshare/);
  await assert.rejects(u.getPrboxx(), /not available/);
  assert.throws(() => new u.GoatBotApis("k").textToImage(), /GoatBotApis/);
});

test("getStreamsFromAttachment: url stream + buffer passthrough + url-হীন error", async () => {
  const fetchFn = async () => new Response("hi");
  const [stream, buf] = await u.getStreamsFromAttachment(
    [{ url: "https://x.test/a" }, Buffer.from("b")], fetchFn);
  let text = "";
  for await (const c of stream) text += c;
  assert.equal(text, "hi");
  assert.equal(buf.toString(), "b");
  await assert.rejects(u.getStreamsFromAttachment([{ url: null }]), /has no url/);
});

test("global.db live array + global.data banned sync + Threads wrapper", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wpbot-"));
  const goat = new GoatBotCompat({
    dataDir: tmp, cmdsDir: tmp, eventsDir: tmp, logger: { log() {}, warn() {} },
  });
  await goat.usersData.set("8801", { money: 5 });
  assert.equal(global.db.allUserData.find((x) => x.userID === "8801").money, 5);
  global.db.allThreadData = [{ threadID: "123@g.us", threadName: "G", data: {} }];
  assert.equal((await goat.threadsData.get("123@g.us")).threadName, "G");
  // allbox ধাঁচ: Threads.setData + threadBanned.set -> handler gate-এর record
  const rec = await global.GoatBot.Threads.getData("123@g.us");
  await global.GoatBot.Threads.setData("123@g.us", { data: { ...rec.data, banned: 1 } });
  global.data.threadBanned.set("123@g.us", { dateAdded: "now" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await goat.threadsData.get("123@g.us")).banned.status, true);
  global.data.threadBanned.delete("123@g.us");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await goat.threadsData.get("123@g.us")).banned.status, false);
  assert.equal(typeof global.utils.findUid, "function");
  assert.equal(typeof global.utils.getStreamsFromAttachment, "function");
  assert.equal(typeof global.utils.log.dev, "function");
});

test("api.getThreadList: INBOX-এ group list, PENDING-এ খালি, sock ছাড়া খালি", async () => {
  const sock = {
    groupFetchAllParticipating: async () => ({
      "1@g.us": { id: "1@g.us", subject: "One", participants: [{ id: "8801@s.whatsapp.net", admin: "admin" }] },
      "2@g.us": { id: "2@g.us", subject: "Two", participants: [] },
    }),
  };
  const api = makeApi({ sock: () => sock, keyStore: new Map(), nameOf: (id) => id, botNumber: () => "8800" });
  const list = await api.getThreadList(1, null, ["INBOX"]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].adminIDs, ["8801"]);
  assert.deepEqual(await api.getThreadList(100, null, ["PENDING"]), []);
  const noSock = makeApi({ sock: () => null, keyStore: new Map(), nameOf: (id) => id, botNumber: () => "" });
  assert.deepEqual(await noSock.getThreadList(100, null, ["INBOX"]), []);
});
