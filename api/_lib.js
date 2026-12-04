const { Redis } = require("@upstash/redis");

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});

async function mail(to, subject, text) {
  if (!process.env.RESEND_API_KEY || !to) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.FROM_EMAIL || "onboarding@resend.dev", to, subject, text }),
    });
  } catch (e) { console.error("mail failed", e); }
}

const isAdmin = (req) =>
  !!process.env.ADMIN_PASSWORD && req.headers["x-admin-password"] === process.env.ADMIN_PASSWORD;

const siteUrl = (req) => process.env.SITE_URL || "https://" + req.headers.host;
const clean = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);

module.exports = { redis, mail, isAdmin, siteUrl, clean };
