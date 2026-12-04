# Fresh Start Cleaning: deploy guide

Customers book a free in-person estimate. After you agree on a price, they pay a deposit by card or Apple Pay on Stripe's hosted checkout.

## 1. Put it on Vercel
1. Create a GitHub repo and push this folder. Import it at vercel.com/new (Framework: Other).
2. In the project, open Storage, add **Upstash Redis** (free tier). It adds the database variables automatically.

## 2. Stripe
1. Create a Stripe account and copy your **secret key** (Developers, API keys).
2. After the first deploy, add a webhook endpoint: `https://YOUR-DOMAIN/api/webhook`, event `checkout.session.completed`. Copy the **signing secret**.
3. Apple Pay: Settings, Payment methods, turn on Apple Pay and Google Pay. Stripe's hosted Checkout then shows them automatically on supported devices.

## 3. Email (optional but recommended)
Create a free Resend account, copy the API key, and verify your sending domain (until then Resend only sends to your own address).

## 4. Environment variables (Vercel, Settings, Environment Variables)
| Name | Value |
|---|---|
| STRIPE_SECRET_KEY | sk_live_... (use sk_test_... first) |
| STRIPE_WEBHOOK_SECRET | whsec_... |
| ADMIN_PASSWORD | a long password only you know |
| OWNER_EMAIL | where new-request alerts go |
| RESEND_API_KEY | re_... (optional) |
| FROM_EMAIL | e.g. Fresh Start <hello@yourdomain.com> (optional) |
| SITE_URL | https://your-domain.com (optional) |

Redeploy after adding variables.

## 5. Use it
- Customers: your site's home page.
- You: `/admin.html`. Enter the agreed price, the deposit (fills in 30%) and the cleaning date. The customer is emailed, pays, and the booking turns to Booked automatically.

## Test first
Use Stripe test mode with card 4242 4242 4242 4242, any future date, any CVC.
