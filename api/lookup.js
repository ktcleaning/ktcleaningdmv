const { redis } = require("./_lib");

module.exports = async (req, res) => {
  const code = String(req.query.code || ""), email = String(req.query.email || "").toLowerCase(), token = String(req.query.token || "");
  const r = await redis.get("req:" + code);
  const ok = r && ((email && r.email === email) || (token && r.token && r.token === token));
  if (!ok) return res.status(404).json({ error: "Not found" });
  const { status, when, type, kind, beds, baths, quote, deposit, cleanWhen, balanceStatus, balanceAmount, offline } = r;
  res.status(200).json({ code, status, when, type, kind, beds, baths, quote, deposit, cleanWhen, balanceStatus, balanceAmount, offline });
};
