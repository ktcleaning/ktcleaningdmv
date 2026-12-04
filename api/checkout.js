const Stripe = require("stripe");
const { redis, siteUrl } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { code, email, token, kind } = req.body || {};
  const r = await redis.get("req:" + code);
  const ok = r && ((email && r.email === String(email).toLowerCase()) || (token && r.token && r.token === String(token)));
  if (!ok) return res.status(404).json({ error: "Booking not found" });
  const balance = kind === "balance";
  if (balance ? !(r.status === "booked" && r.balanceStatus === "requested") : r.status !== "quoted")
    return res.status(400).json({ error: balance ? "No balance is due on this booking yet." : "This booking is not ready for a deposit." });
  const amount = balance ? r.balanceAmount : r.deposit;

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const site = siteUrl(req);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: r.email,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: Math.round(amount * 100),
        product_data: { name: (balance ? "Cleaning balance " : "Cleaning deposit ") + r.code, description: r.cleanWhen },
      },
    }],
    metadata: { code: r.code, kind: balance ? "balance" : "deposit" },
    ...(balance ? {} : { custom_text: { submit: { message: "The deposit is non-refundable if you cancel. Reschedule with at least 24 hours’ notice and it carries over to your new date." } } }),
    success_url: site + "/?paid=" + r.code + (balance ? "&k=balance" : ""),
    cancel_url: site + "/#mybookings",
  });
  res.status(200).json({ url: session.url });
};
