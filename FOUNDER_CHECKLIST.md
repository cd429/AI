# Founder setup checklist

Everything here needs you (Connor), because it involves accounts, money or approval.
Exact click-by-click steps for each item are in `DEPLOYMENT.md`. Nothing has been bought,
deployed or connected to real credentials.

## Accounts to create

- [ ] **Domain**: buy one (for example at Cloudflare or Namecheap). Needed for email sending and the live site.
- [ ] **Supabase** (database): create a project in a US region. Copy the connection strings and CA certificate. `DEPLOYMENT.md` section 1.
- [ ] **Vercel** (hosting): import the GitHub repo `cd429/AI`, branch `product-pivot` (or merge to `main` first). Section 3.
- [ ] **Resend** (email): create an account, verify your domain, create an API key. Section 2.
- [ ] **Stripe** (billing, test mode): create an account, create the four monthly prices (Founder, Professional, Business, Agency), copy test keys and the webhook secret. Section 4.

## Credentials to set (in Vercel, never in the repo)

- [ ] `DATABASE_URL` (app role), `DATABASE_ADMIN_URL` (for migrations only), `DATABASE_CA_CERT`
- [ ] `NEXT_PUBLIC_APP_URL` (your domain)
- [ ] `RESEND_API_KEY`, `EMAIL_FROM`
- [ ] `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`
- [ ] Leave `STRIPE_ALLOW_LIVE` unset until you decide to take real payments.

The full list with descriptions is in `.env.example`.

## Not needed yet

- **OAuth (Google/GitHub sign-in)**: not used. Sign-in is email and password, built in.
- **GitHub App**: planned for automatic re-scans; not built. No setup needed now.
- **AI provider key**: not needed. The product works with no AI service.

## Before launch

- [ ] Replace [bracket] placeholders in the legal drafts and have a lawyer review them.
- [ ] Set `NEXT_PUBLIC_SUPPORT_EMAIL` and `NEXT_PUBLIC_SECURITY_EMAIL`.
- [ ] Run `npm run admin:grant -- your@email` once to open the Founder console.
- [ ] **Approve deployment.** Tell Claude when the accounts above exist; it will run migrations,
      deploy, and check the live site with you.
- [ ] Later: approve switching Stripe to live mode, after a full test-mode purchase works.
