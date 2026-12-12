import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) {
    return (
      <div>
        <h1 className="text-xl font-semibold">Link missing</h1>
        <p className="mt-2 text-sm text-fg-2">Open the link from your email, or <Link className="text-accent" href="/forgot-password">request a new one</Link>.</p>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mb-6 mt-1 text-sm text-fg-2">All other sessions will be signed out.</p>
      <ResetForm token={token} />
    </div>
  );
}
