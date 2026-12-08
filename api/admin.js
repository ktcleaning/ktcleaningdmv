const { redis, mail, isAdmin, siteUrl } = require("./_lib");

const METHODS = ["Cash", "Zelle", "Card", "Other"];
const SLOTS = ["9:00 AM", "12:00 PM", "3:00 PM"];
const isDone = (r) => r.status === "booked" && (r.completedAt || r.balanceStatus === "paid");

module.exports = async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const lockKey = "rl:admin:" + ip;
  if ((Number(await redis.get(lockKey)) || 0) >= 10)
    return res.status(429).json({ error: "Too many wrong attempts. Try again in an hour." });
  if (!isAdmin(req)) {
    const n = await redis.incr(lockKey);
    if (n === 1) await redis.expire(lockKey, 3600);
    return res.status(401).json({ error: "Wrong password" });
  }
  await redis.del(lockKey);

  if (req.method === "GET") {
    const codes = await redis.smembers("reqs");
    const recs = codes.length ? await redis.mget(...codes.map((c) => "req:" + c)) : [];
    return res.status(200).json({ requests: recs.filter(Boolean).sort((a, b) => b.created - a.created) });
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const r = await redis.get("req:" + b.code);
    if (!r) return res.status(404).json({ error: "Request not found" });

    if (b.action === "quote") {
      const quote = Number(b.quote), deposit = Number(b.deposit);
      if (!(quote > 0) || !(deposit > 0) || deposit > quote || !/^\d{4}-\d{2}-\d{2}$/.test(b.cleanDate || ""))
        return res.status(400).json({ error: "Enter a price, a deposit no more than the price, and a cleaning date." });
      r.quote = quote; r.deposit = deposit; r.status = "quoted";
      r.cleanWhen = new Date(b.cleanDate + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) + " at " + b.cleanTime;
      await redis.set("req:" + r.code, r);
      await mail(r.email, "Your cleaning price is ready (" + r.code + ")",
        `Hi ${r.name},\n\nYour price is $${quote} for ${r.cleanWhen}.\nTo lock in your date, pay the $${deposit} deposit by Zelle, card or Apple Pay. Open this link for the options:\n${siteUrl(req)}/?b=${r.code}.${r.token || ""}#mybookings\n\nPrefer cash? Call (571) 447-2915.\n\nThe deposit comes off your final bill. Cancel or reschedule at least 24 hours ahead. The deposit is non-refundable, but it carries over as credit if you reschedule.\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
    } else if (b.action === "booked") {
      if (r.status !== "quoted") return res.status(400).json({ error: "Only a quoted booking can be marked as deposit received." });
      r.status = "booked"; r.offline = null; r.depositMethod = METHODS.includes(b.method) ? b.method : "Other";
      await redis.set("req:" + r.code, r);
      await mail(r.email, "You are booked (" + r.code + ")",
        `Hi ${r.name},\n\nWe received your $${r.deposit} deposit. You are booked for ${r.cleanWhen}.\nThe balance of $${r.quote - r.deposit} is due after the clean.\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
    } else if (b.action === "balance") {
      if (r.status !== "booked" || r.balanceStatus === "paid")
        return res.status(400).json({ error: "A balance can only be requested on a booked job that is not paid in full." });
      const amount = Math.round(Number(b.amount) * 100) / 100;
      if (!(amount > 0) || amount > 20000) return res.status(400).json({ error: "Enter the balance amount." });
      r.balanceAmount = amount; r.balanceStatus = "requested"; r.offline = null;
      await redis.set("req:" + r.code, r);
      await mail(r.email, "Balance due for your cleaning (" + r.code + ")",
        `Hi ${r.name},\n\nThank you for choosing KT Cleaning! The remaining balance is $${amount}.\nYou can pay it by Zelle, card or Apple Pay. Open this link for the options:\n${siteUrl(req)}/?b=${r.code}.${r.token || ""}#mybookings\n\nPrefer cash? Call (571) 447-2915.\n\n— KT Cleaning`);
    } else if (b.action === "balance_paid") {
      if (r.status !== "booked") return res.status(400).json({ error: "Only booked jobs can be marked paid." });
      r.balanceStatus = "paid"; r.offline = null; r.balanceMethod = METHODS.includes(b.method) ? b.method : "Other";
      await redis.set("req:" + r.code, r);
      await mail(r.email, "Paid in full (" + r.code + ")",
        `Hi ${r.name},\n\nWe received your payment. You are paid in full. Thank you for choosing KT Cleaning!\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
    } else if (b.action === "reschedule") {
      if ((r.status !== "quoted" && r.status !== "booked") || isDone(r))
        return res.status(400).json({ error: "Only upcoming quoted or booked cleanings can be rescheduled." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.cleanDate || "") || !SLOTS.includes(b.cleanTime))
        return res.status(400).json({ error: "Pick a new cleaning date and time." });
      r.cleanWhen = new Date(b.cleanDate + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) + " at " + b.cleanTime;
      await redis.set("req:" + r.code, r);
      await mail(r.email, "Your cleaning has been rescheduled (" + r.code + ")",
        `Hi ${r.name},\n\nYour cleaning is now scheduled for ${r.cleanWhen}.${r.status === "booked" ? "\nYour deposit carries over to the new date." : ""}\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
    } else if (b.action === "complete") {
      if (r.status !== "booked" || isDone(r)) return res.status(400).json({ error: "Only a booked job that is not yet completed can be marked completed." });
      r.completedAt = Date.now(); await redis.set("req:" + r.code, r);
    } else if (b.action === "uncomplete") {
      if (!r.completedAt || r.balanceStatus === "paid") return res.status(400).json({ error: "This job can't be reopened." });
      r.completedAt = null; await redis.set("req:" + r.code, r);
    } else if (b.action === "cancel") {
      if (isDone(r)) return res.status(400).json({ error: "A completed job can't be canceled." });
      r.status = "canceled"; await redis.set("req:" + r.code, r);
      await redis.del("slot:" + r.date + "|" + r.time);
    } else if (b.action === "delete") {
      if (r.status !== "canceled") return res.status(400).json({ error: "Cancel the booking before deleting it." });
      await redis.del("req:" + r.code);
      await redis.srem("reqs", r.code);
    } else return res.status(400).json({ error: "Unknown action" });

    return res.status(200).json({ ok: true });
  }
  res.status(405).json({ error: "Method not allowed" });
};
