const Stripe = require("stripe");
const { redis, mail } = require("./_lib");

const raw = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  req.on("data", (d) => chunks.push(d));
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});

async function handler(req, res) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let event;
  try {
    event = stripe.webhooks.constructEvent(await raw(req), req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (e) {
    return res.status(400).send("Bad signature");
  }
  if (event.type === "checkout.session.completed") {
    const meta = event.data.object.metadata || {};
    const code = meta.code;
    const r = code && (await redis.get("req:" + code));
    if (r && meta.kind === "balance") {
      if (r.balanceStatus !== "paid") {
        r.balanceStatus = "paid";
        await redis.set("req:" + code, r);
        await mail(r.email, "Paid in full (" + code + ")",
          `Hi ${r.name},\n\nWe received your balance of $${r.balanceAmount}. You are paid in full. Thank you for choosing KT Cleaning!\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
        await mail(process.env.OWNER_EMAIL, "Balance paid " + code, `${r.name} paid the balance of $${r.balanceAmount}.`);
      }
    } else if (r && r.status !== "booked") {
      r.status = "booked";
      await redis.set("req:" + code, r);
      await mail(r.email, "You are booked (" + code + ")",
        `Hi ${r.name},\n\nWe received your $${r.deposit} deposit. You are booked for ${r.cleanWhen}.\nThe balance of $${r.quote - r.deposit} is due after the clean.\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
      await mail(process.env.OWNER_EMAIL, "Deposit paid " + code, `${r.name} paid $${r.deposit}. Cleaning: ${r.cleanWhen}, ${r.addr}.`);
    }
  }
  res.status(200).json({ received: true });
}

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
