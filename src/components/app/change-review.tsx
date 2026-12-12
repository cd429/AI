"use client";

import { useActionState } from "react";
import { reviewChangeAction } from "@/app/(app)/app/applications/actions";
import { SubmitButton } from "./form-bits";

type State = { error?: string; ok?: string };

export function ChangeReview({ appId, changeId, status, note, disabled }: { appId: string; changeId: string; status: string; note: string | null; disabled: boolean }) {
  const [state, action] = useActionState<State, FormData>(reviewChangeAction.bind(null, appId, changeId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="text-xs text-fg-3">Review status
        <select name="status" defaultValue={status} disabled={disabled} className="mt-1 block h-8 rounded-md border border-border bg-bg-2 px-2 text-xs text-fg">
          <option value="new">New</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="reviewed">Reviewed</option>
        </select>
      </label>
      <label className="min-w-48 flex-1 text-xs text-fg-3">Note
        <input name="note" defaultValue={note ?? ""} maxLength={4000} disabled={disabled} className="mt-1 block h-8 w-full rounded-md border border-border bg-bg-2 px-2 text-xs text-fg" placeholder="Why this change is expected, ticket link…" />
      </label>
      {!disabled && <SubmitButton size="sm" variant="secondary" pendingText="Saving">Save</SubmitButton>}
      {state.ok && <span className="text-xs text-success" role="status">{state.ok}</span>}
      {state.error && <span className="text-xs text-critical" role="alert">{state.error}</span>}
    </form>
  );
}
