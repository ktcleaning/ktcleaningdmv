const crypto = require("crypto");
const { redis, mail, clean } = require("./_lib");

function closedKeys(y){
  const nth=(m,dow,n)=>{const d=new Date(y,m,1);let c=0;for(;;){if(d.getDay()===dow&&++c===n)return d.getDate();d.setDate(d.getDate()+1)}};
  return {[y+"-11-"+nth(10,4,4)]:"Thanksgiving",[y+"-12-25"]:"Christmas Day",[y+"-1-1"]:"New Year’s Day"};
}
const SLOTS = ["9:00 AM", "12:00 PM", "3:00 PM"];

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const b = req.body || {};
  if (b.website) return res.status(200).json({ code: "FS-00000", when: clean(b.when, 80) }); // honeypot: bots fill this hidden field
  const r = {
    type: clean(b.type, 60), beds: clean(b.beds, 10), baths: clean(b.baths, 10), kind: clean(b.kind, 60),
    notes: clean(b.notes, 1000), date: clean(b.date, 12), time: clean(b.time, 10), when: clean(b.when, 80),
    name: clean(b.name, 80), email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 30), addr: clean(b.addr, 200),
  };
  const photo = b.photoQuote === true;
  if (photo) { r.date = ""; r.time = ""; r.when = "Photo quote (no visit)"; }
  if (b.agreed !== true) return res.status(400).json({ error: "Please agree to the booking policy to continue." });
  if (!r.name || !/^\S+@\S+\.\S+$/.test(r.email) || r.phone.replace(/\D/g, "").length < 10 || r.addr.length < 6 || !r.type)
    return res.status(400).json({ error: "Please complete all required fields." });
  if (!photo) {
    if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(r.date) || !SLOTS.includes(r.time))
      return res.status(400).json({ error: "Pick a valid date and time." });
    const closed = closedKeys(+r.date.slice(0, 4))[r.date];
    if (closed) return res.status(400).json({ error: "We are closed for " + closed + ". Please pick another date." });
  }

  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  for (const k of ["rl:ip:" + ip, "rl:em:" + r.email]) {
    const n = await redis.incr(k);
    if (n === 1) await redis.expire(k, 3600);
    if (n > (k.startsWith("rl:ip") ? 5 : 3))
      return res.status(429).json({ error: "Too many requests. Please try again in an hour or call us." });
  }

  const code = "FS-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  if (!photo) {
    const locked = await redis.set("slot:" + r.date + "|" + r.time, code, { nx: true });
    if (!locked) return res.status(409).json({ error: "That time was just taken. Pick another." });
  }

  const rec = Object.assign({ code, token: crypto.randomBytes(9).toString("hex"), photoQuote: photo, status: "estimate", agreedAt: Date.now(), quote: null, deposit: null, cleanWhen: null, created: Date.now() }, r);
  await redis.set("req:" + code, rec);
  await redis.sadd("reqs", code);

  if (photo) {
    await mail(process.env.OWNER_EMAIL, "New PHOTO quote request " + code,
      `${r.name} · ${r.phone}\n${r.addr}\nPHOTO QUOTE: no visit scheduled. The customer was asked to text photos to (571) 447-2915 or reply to the confirmation email.\n${r.kind}, ${r.type}, ${r.beds} bed, ${r.baths} bath\nNotes: ${r.notes || "none"}`);
    await mail(r.email, "We got your quote request (" + code + ")",
      `Hi ${r.name},\n\nThanks for reaching out! To price your clean without a visit, please send photos of the areas you would like cleaned (kitchen, bathrooms, living areas and bedrooms).\n\nText them to (571) 447-2915, or reply to this email with the photos. Please include your code ${code}.\n\nWe will send your price by email. You only pay a deposit after you agree to it.\n\nReference: ${code}\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
  } else {
    await mail(process.env.OWNER_EMAIL, "New estimate request " + code,
      `${r.name} · ${r.phone}\n${r.addr}\nEstimate visit: ${r.when}\n${r.kind}, ${r.type}, ${r.beds} bed, ${r.baths} bath\nNotes: ${r.notes || "none"}`);
    await mail(r.email, "Your estimate visit is booked (" + code + ")",
      `Hi ${r.name},\n\nYour free estimate visit is booked for ${r.when}.\nWe will give you a price in person. You only pay a deposit after you agree to it.\nTo cancel or reschedule, call (571) 447-2915 at least 24 hours ahead.\nCan't make it? Text photos of the space to (571) 447-2915 and we can price it without a visit.\n\nReference: ${code}\n\nQuestions? Call (571) 447-2915.\n\n— KT Cleaning`);
  }

  res.status(200).json({ code, when: r.when });
};
