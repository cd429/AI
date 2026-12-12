import "server-only";

// Server-side configuration. Values are read lazily so that `next build` works
// without secrets; anything required throws a clear error when first used.
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}. See .env.example and DEPLOYMENT.md.`);
  return v;
}

export const env = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get appUrl() {
    return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY ?? null;
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? "NEXAVRYN <no-reply@nexavryn.com>";
  },
  get stripeSecretKey() {
    return process.env.STRIPE_SECRET_KEY ?? null;
  },
  get stripeWebhookSecret() {
    return process.env.STRIPE_WEBHOOK_SECRET ?? null;
  },
  /** Explicit opt-in for showing email links in the server log when no email provider is configured (development only). */
  get devEmailToConsole() {
    return process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY;
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? null;
  },
  get requireEmailVerification() {
    return process.env.REQUIRE_EMAIL_VERIFICATION !== "false";
  },
};
