const { Redis } = require("@upstash/redis");

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});

async function mail(to, subject, text) {
  if (!process.env.RESEND_API_KEY) { console.error("mail skipped: RESEND_API_KEY is not set"); return; }
  if (!to) { console.error("mail skipped: no recipient for", subject); return; }
  const replyTo = process.env.REPLY_TO || process.env.OWNER_EMAIL;
  const payload = { from: process.env.FROM_EMAIL || "onboarding@resend.dev", to, subject, text };
  if (replyTo && replyTo.toLowerCase() !== String(to).toLowerCase()) payload.reply_to = replyTo;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) console.error("mail rejected by Resend:", r.status, await r.text(), "| from:", process.env.FROM_EMAIL || "(FROM_EMAIL not set)");
  } catch (e) { console.error("mail failed", e); }
}

const isAdmin = (req) =>
  !!process.env.ADMIN_PASSWORD && req.headers["x-admin-password"] === process.env.ADMIN_PASSWORD;

const siteUrl = (req) => process.env.SITE_URL || "https://" + req.headers.host;
const clean = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);

module.exports = { redis, mail, isAdmin, siteUrl, clean };
