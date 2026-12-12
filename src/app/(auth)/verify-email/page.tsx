import type { Metadata } from "next";
import Link from "next/link";
import { withSystem } from "@/lib/db";
import { consumeToken } from "@/lib/auth/tokens";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token } = await searchParams;
  let ok = false;
  if (typeof token === "string" && token) {
    ok = await withSystem(async (tx) => {
      const id = await consumeToken(tx, token, "verify_email");
      if (!id) return false;
      await tx.query("update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1", [id]);
      return true;
    });
  }
  return (
    <div>
      <h1 className="text-xl font-semibold">{ok ? "Email verified" : "This link is invalid or has expired"}</h1>
      <p className="mb-6 mt-2 text-sm text-fg-2">
        {ok ? "Thanks. You can now import repository snapshots." : "Sign in and use “Resend verification email” from the banner at the top of the app."}
      </p>
      <Link href="/app" className={buttonVariants()}>Continue to NEXAVRYN</Link>
    </div>
  );
}
