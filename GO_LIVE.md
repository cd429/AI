# Go live without a terminal (about 20 minutes)

Every step is in a web dashboard. You will need: your Supabase, Vercel and Resend accounts
(all signed in with GitHub), your domain registrar, and a password manager.

## 1. Database (Supabase, 5 min)

1. Supabase → **New project**. Name `nexavryn`, region **US East**, generate a database password
   and save it in your password manager. Wait for the project to finish creating.
2. In your password manager, generate a second password: **32 characters, letters and numbers only**.
   Call it the *app password*.
3. Open `db/supabase-setup.sql` on GitHub (`cd429/AI`, branch `product-pivot`) → **Raw** → copy all.
4. Supabase → **SQL Editor** → **New query** → paste. On the last line, replace
   `CHANGE_ME_TO_A_LONG_RANDOM_PASSWORD` with the app password. Click **Run**. You should see "Success".
5. Supabase → **Connect** (top bar) → **Transaction pooler**. Copy the URI. It looks like
   `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-us-east-1.pooler.supabase.com:6543/postgres`.
   Change it to your **DATABASE_URL**:
   - replace `postgres.` at the start of the user with `nexavryn_app.` (keep the part after the dot),
   - replace `[YOUR-PASSWORD]` with the app password.

## 2. Email (Resend, 5 min, can be finished later)

1. Resend → **Domains** → **Add domain** → use `mail.yourdomain.com` (a subdomain keeps your main domain's reputation separate).
2. Add the DNS records Resend shows at your domain registrar. Click **Verify** (can take a few minutes to hours).
3. Resend → **API Keys** → **Create**, permission **Sending access**, domain the one above. Copy it (this is `RESEND_API_KEY`).
   Delete any older key you pasted anywhere.

## 3. Website (Vercel, 10 min)

1. Vercel → **Add New → Project** → import `cd429/AI`.
2. Under **Environment Variables** add:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | from step 1.5 |
   | `NEXT_PUBLIC_APP_URL` | `https://yourdomain.com` |
   | `NEXT_PUBLIC_APP_DOMAIN` | `yourdomain.com` |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | an inbox you read |
   | `NEXT_PUBLIC_SECURITY_EMAIL` | an inbox you read |
   | `RESEND_API_KEY` | from step 2.3 (skip if not ready) |
   | `EMAIL_FROM` | `NEXAVRYN <no-reply@mail.yourdomain.com>` |
   | `REQUIRE_EMAIL_VERIFICATION` | `true` once email works, `false` until then |

   Leave every Stripe variable out for now; billing shows a "dev mode" label.
3. **Deploy**. Then open `https://<project>.vercel.app/api/health`; it should say `"status":"ok"`.
4. Project → **Settings → Git** → set **Production Branch** to `product-pivot` (or merge it into `main`).
5. Project → **Settings → Domains** → add `yourdomain.com` and `www.yourdomain.com`. Add the DNS
   records Vercel shows at your registrar. HTTPS is automatic.

## 4. Make yourself admin

Sign up on the live site with your email. Then in Supabase **SQL Editor** run:

```sql
update users set is_platform_admin = true where email = 'you@example.com';
```

The **Founder console** link appears in the sidebar.
