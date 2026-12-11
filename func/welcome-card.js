// Welcome canvas card — WhatsApp equivalent of GoatBot-Pro scripts/events welcome canvas
// image, self-written (sharp SVG render, no upstream
// code/asset copied). If avatar unavailable (privacy), initials circle is used.
// Handler calls it only if config `events.welcomeCard.enable` is on; on any
// error the handler falls back to plain-text welcome.

import sharp from "sharp";

export function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

export function truncate(value, max) {
  const s = String(value ?? "").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function initials(name) {
  const clean = String(name ?? "").replace(/[^\p{L}\p{N} ]/gu, " ").trim();
  if (!clean) return "?";
  // for numbers, last 2 digits; for names, first letters
  if (/^\d+$/.test(clean.replaceAll(" ", ""))) return clean.replaceAll(" ", "").slice(-2);
  return clean.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase();
}

export function buildWelcomeSvg({ userName = "", groupName = "", memberCount = "", hasAvatar = false } = {}) {
  const user = escapeXml(truncate(userName, 28));
  const group = escapeXml(truncate(groupName, 42));
  const member = memberCount ? `Member #${escapeXml(truncate(memberCount, 10))}` : "";
  const avatar = hasAvatar
    ? `<circle cx="600" cy="205" r="96" fill="none" stroke="#25d366" stroke-width="6"/>`
    : `<circle cx="600" cy="205" r="92" fill="#128c7e"/>
       <text x="600" y="232" text-anchor="middle" font-family="sans-serif" font-size="72" font-weight="700" fill="#ffffff">${escapeXml(initials(userName))}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#075e54"/><stop offset="1" stop-color="#0b141a"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  ${avatar}
  <text x="600" y="385" text-anchor="middle" font-family="sans-serif" font-size="54" font-weight="700" letter-spacing="6" fill="#25d366">WELCOME</text>
  <text x="600" y="452" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="600" fill="#ffffff">${user}</text>
  <text x="600" y="510" text-anchor="middle" font-family="sans-serif" font-size="34" fill="#d9fdd3">${group}</text>
  ${member ? `<text x="600" y="562" text-anchor="middle" font-family="sans-serif" font-size="28" fill="#aebac1">${member}</text>` : ""}
</svg>`;
}

export async function makeWelcomeCard({ userName, groupName, memberCount, avatarBuffer } = {}) {
  let avatar = null;
  if (avatarBuffer?.length) {
    try {
      // 184x184 avatar with circular mask; corrupt/unknown format falls back to initials
      const mask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="184" height="184"><circle cx="92" cy="92" r="92" fill="#fff"/></svg>`);
      avatar = await sharp(avatarBuffer)
        .resize(184, 184, { fit: "cover" })
        .composite([{ input: mask, blend: "dest-in" }])
        .png().toBuffer();
    } catch { avatar = null; }
  }
  const base = sharp(Buffer.from(buildWelcomeSvg({
    userName, groupName, memberCount, hasAvatar: !!avatar,
  })));
  if (avatar) base.composite([{ input: avatar, left: 600 - 92, top: 205 - 92 }]);
  return base.png().toBuffer();
}

// Profile picture URL -> buffer, with size/timeout cap. Null on any fail
// (WhatsApp gives no URL under privacy — then initials card goes).
export async function fetchAvatarBuffer(sock, jid, { timeoutMs = 3000, maxBytes = 2_000_000, fetchFn = fetch } = {}) {
  try {
    if (!sock?.profilePictureUrl) return null;
    const url = await Promise.race([
      sock.profilePictureUrl(jid, "image"),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    if (!url) return null;
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length <= maxBytes ? buf : null;
  } catch { return null; }
}
