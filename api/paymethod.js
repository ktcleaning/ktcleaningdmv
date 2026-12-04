const { redis, mail } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { code, email, token, kind } = req.body || {};
  const r = await redis.get("req:" + code);
  const ok = r && ((email && r.email === String(email).toLowerCase()) || (token && r.token && r.token === String(token)));
  if (!ok) return res.status(404).json({ error: "Booking not found" });

  const okStage = kind === "deposit" ? r.status === "quoted"
    : kind === "balance" ? r.status === "booked" && r.balanceStatus === "requested" : false;
  if (!okStage) return res.status(400).json({ error: "Nothing is due on this booking right now." });

  r.offline = kind;
  await redis.set("req:" + r.code, r);
  const amount = kind === "balance" ? r.balanceAmount : r.deposit;
  await mail(process.env.OWNER_EMAIL, "Zelle or cash chosen " + r.code,
    `${r.name} plans to pay the ${kind} of $${amount} by Zelle or cash.\nMark it received in the admin page once you have it.`);
  res.status(200).json({ ok: true });
};
