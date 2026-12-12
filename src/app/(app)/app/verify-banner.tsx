"use client";

import { useActionState } from "react";
import { resendVerificationAction, type FormState } from "@/app/(auth)/actions";

export function VerifyBanner({ required = true }: { required?: boolean }) {
  const [state, action, pending] = useActionState<FormState>(async () => resendVerificationAction(), {});
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2.5 text-sm text-fg-2 md:px-10" role="status">
      <span>{required ? "Verify your email address to import repository snapshots. Check your inbox for the link." : "Your email address is not verified yet. Check your inbox for the link."}</span>
      <form action={action}>
        <button disabled={pending} className="font-medium text-accent hover:underline">{pending ? "Sending…" : "Resend verification email"}</button>
      </form>
      {state.ok && <span>{state.ok}</span>}
      {state.error && <span className="text-critical">{state.error}</span>}
    </div>
  );
}
