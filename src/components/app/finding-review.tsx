"use client";

import { useTransition } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { reviewFindingAction } from "@/app/(app)/app/applications/actions";
import { useToast } from "./toast";

export function FindingReview({ appId, findingKey, status, canReview }: { appId: string; findingKey: string; status?: "user_confirmed" | "rejected"; canReview: boolean }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  if (!canReview) return null;
  const run = (s: "user_confirmed" | "rejected" | "clear") =>
    start(async () => {
      try {
        await reviewFindingAction(appId, findingKey, s);
      } catch {
        toast("error", "Could not save the review.");
      }
    });
  return (
    <div className="flex items-center gap-1" aria-busy={pending}>
      {status ? (
        <button disabled={pending} onClick={() => run("clear")} className="rounded p-1 text-fg-3 hover:bg-surface-2 hover:text-fg" title="Clear your review" aria-label="Clear review"><RotateCcw className="size-3.5" /></button>
      ) : (
        <>
          <button disabled={pending} onClick={() => run("user_confirmed")} className="rounded p-1 text-fg-3 hover:bg-success-soft hover:text-success" title="Confirm this finding" aria-label="Confirm finding"><Check className="size-3.5" /></button>
          <button disabled={pending} onClick={() => run("rejected")} className="rounded p-1 text-fg-3 hover:bg-critical-soft hover:text-critical" title="Mark as incorrect" aria-label="Reject finding"><X className="size-3.5" /></button>
        </>
      )}
    </div>
  );
}
