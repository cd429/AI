# Deploying NEXAVRYN

This guide is written for a founder without a deep engineering background. Follow it top to bottom. **Nothing here has been deployed yet.** Deployment, paid accounts and live payments all need your approval first.

Recommended setup: **Vercel** (hosting), **Supabase** (Postgres database), **Resend** (email) and **Stripe** (billing, test mode first).

---

## 0. What you need before starting

- A GitHub account with access to `cd429/AI` (branch `product-pivot`, or `main` after merging)
- A domain name (optional at first; Vercel gives you a free `*.vercel.app` address)
- About 60 minutes

---

## 1. Database: Supabase

1. Create an account at supabase.com and click **New project**. Choose a region close to your users (for example US East), and save the database password somewhere safe such as a password manager.
2. Open **Project Settings → Database → Connection string**.
   - Copy the **Session pooler / direct** URI. This is your **`DATABASE_ADMIN_URL`** (user `postgres`). It is used only for migrations and must never be put in Vercel.
3. On your own computer, in the project folder:
   ```bash
   npm install
   DATABASE_ADMIN_URL="postgres://postgres:...@...supabase.com:5432/postgres" \
   NEXAVRYN_APP_DB_PASSWORD="choose-a-long-random-password-32chars" \
   npm run db:migrate
   ```
   This creates all tables, the row-level security policies and a limited role called `nexavryn_app` with the password you chose.
4. Build the runtime connection string (**`DATABASE_URL`**) from Supabase's **Transaction pooler** string (port **6543**). Replace the user with `nexavryn_app.<your-project-ref>` and the password with `NEXAVRYN_APP_DB_PASSWORD`:
   ```
   postgres://nexavryn_app.<project-ref>:<app-password>@aws-0-<region>.pooler.supabase.com:6543/postgres
   ```
   Do **not** add `?sslmode=...` to this URL. The app turns on TLS automatically for Supabase hosts.
5. Optional, recommended: download Supabase's CA certificate (**Database settings → SSL configuration**) and set it as `DATABASE_CA_CERT` so the TLS certificate is verified.
6. Backups: the Supabase Pro plan includes daily backups. Point-in-time recovery is a paid add-on.

## 2. Email: Resend

1. Create an account at resend.com, add your domain under **Domains**, and add the DNS records it shows you at your domain registrar.
2. Create an API key with **Sending access** only. This is **`RESEND_API_KEY`**.
3. Set **`EMAIL_FROM`**, for example `NEXAVRYN <no-reply@yourdomain.com>`.

Without email configured, production sign-ups cannot verify their email address.

## 3. Hosting: Vercel

1. At vercel.com choose **Add New → Project**, import `cd429/AI`, and select the branch.
2. Framework preset: **Next.js**. You can leave the build settings at their defaults.
3. Under **Environment Variables**, add the values from `.env.example`:
   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Pooled `nexavryn_app` URL from step 1.4 |
   | `DATABASE_CA_CERT` | Optional, from step 1.5 |
   | `NEXT_PUBLIC_APP_URL` | `https://yourdomain.com` (or the vercel.app URL) |
   | `NEXT_PUBLIC_APP_DOMAIN` | `yourdomain.com` |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` / `NEXT_PUBLIC_SECURITY_EMAIL` | Inboxes you actually read |
   | `RESEND_API_KEY`, `EMAIL_FROM` | From step 2 |
   | `REQUIRE_EMAIL_VERIFICATION` | `true` |
   | Stripe variables | Leave empty until step 4 |
4. Click **Deploy**. When it finishes, open `/api/health`. It should show `"status":"ok"`.
5. **Domain:** go to **Project → Settings → Domains**, add your domain, and create the DNS records Vercel shows you.

**Upload size limit:** Vercel limits request bodies to about 4.5 MB, so NEXAVRYN accepts ZIPs up to 4 MB. Larger repositories will need the planned GitHub App connection.

## 4. Billing: Stripe (test mode first)

1. In the Stripe dashboard, make sure **Test mode** is switched on.
2. Under **Product catalog**, create one product per paid plan (Founder $19, Professional $49, Business $149, Agency $299), each with a monthly recurring price. Copy each price ID (`price_...`) into `STRIPE_PRICE_FOUNDER`, `STRIPE_PRICE_PROFESSIONAL`, `STRIPE_PRICE_BUSINESS` and `STRIPE_PRICE_AGENCY`.
3. Copy the **test** secret key (`sk_test_...`) into `STRIPE_SECRET_KEY`.
4. Under **Developers → Webhooks → Add endpoint**, use the URL `https://yourdomain.com/api/stripe/webhook` and select the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.
5. Turn on the **Customer portal** under **Settings → Billing → Customer portal**.
6. Redeploy, then test a purchase on `/app/billing` with the card `4242 4242 4242 4242`.
7. **Going live** requires your explicit decision. It means live keys, live prices and a live webhook, plus `STRIPE_ALLOW_LIVE=true`. The app refuses live keys without that flag.

## 5. First admin account

1. Register on the live site with your own email.
2. On your computer, run:
   ```bash
   DATABASE_ADMIN_URL="..." npm run admin:grant -- you@yourdomain.com
   ```
3. Sign out and back in. **Founder console** now appears at the bottom of the sidebar (`/admin`).

## 6. After deploying

- Check that sign-up, email verification, password reset, ZIP import, exports and (test) checkout all work.
- In Vercel, set a **spend management** limit.
- Replace the placeholders in the legal drafts (`src/content/legal.ts`) and have counsel review them before launch.

---

## Running locally

```bash
# Postgres 16 running locally, then:
cp .env.example .env.local          # fill in DATABASE_URL / DATABASE_ADMIN_URL
npm install
npm run db:migrate
npm run dev                          # http://localhost:3000
```

Checks:

```bash
npm run typecheck && npm run lint
npm test                             # unit tests
TEST_DATABASE_ADMIN_URL=... TEST_DATABASE_URL=... npm run test:db   # tenant-isolation tests (migrated test DB)
npm run build
REQUIRE_EMAIL_VERIFICATION=false npm start &   # then:
npm run test:e2e                     # Playwright (set CHROMIUM_PATH if browsers can't be downloaded)
```

---

## Estimated monthly infrastructure cost

These are list prices checked on 2026-12-12. They change over time, so confirm them on each provider's pricing page.

| Stage | Vercel | Supabase | Resend | Stripe | Total fixed |
| --- | --- | --- | --- | --- | --- |
| Private testing | Hobby $0 (non-commercial use only) | Free $0 (500 MB, no backups) | Free $0 (3,000 emails/mo, 100/day) | $0 | **$0** |
| Commercial launch (recommended) | Pro $20/mo (1 seat, includes $20 usage credit) | Pro $25/mo (includes $10 compute credit, 8 GB disk, daily backups kept 7 days) | Free, or Pro $20/mo for 50,000 emails | 2.9% + 30¢ per card charge (US standard; check your account) | **$45–65/mo** + Stripe fees |
| Growth | Pro plus usage beyond the credit | Pro plus a larger compute size; PITR add-on $100/mo per 7 days | Pro | Fees scale with revenue | Usage-dependent |

You also need a domain (about $10–20 per year). Vercel Pro includes one free first-year domain on some TLDs. Use the in-app **Cost planner** to model per-customer costs.

Sources: [Vercel Pro plan docs](https://vercel.com/docs/plans/pro-plan), [Supabase pricing](https://supabase.com/pricing), [Resend pricing](https://resend.com/pricing).
