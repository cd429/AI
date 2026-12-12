"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const forbidden = error.name === "ForbiddenError" || /permission/i.test(error.message);
  return (
    <main id="main" className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-semibold">{forbidden ? "You don't have access to that" : "Something went wrong"}</h1>
      <p className="max-w-md text-sm text-fg-2">{forbidden ? "Your role in this organization doesn't allow this action. Ask an owner or admin." : "The error was recorded. Try again, and contact support if it keeps happening."}</p>
      {error.digest && <p className="font-mono text-xs text-fg-3">Reference: {error.digest}</p>}
      <div className="mt-2 flex gap-2">
        <button onClick={reset} className={buttonVariants({ variant: "secondary" })}>Try again</button>
        <Link href="/app" className={buttonVariants()}>Command Center</Link>
      </div>
    </main>
  );
}
