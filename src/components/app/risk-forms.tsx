"use client";

import { useActionState } from "react";
import { reportRiskAction, updateRiskAction } from "@/app/(app)/app/applications/actions";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "./form-bits";

type State = { error?: string; ok?: string; fields?: Record<string, string> };

export function RiskStatusForm({ appId, riskId, status, reason, owner, disabled }: { appId: string; riskId: string; status: string; reason: string | null; owner: string | null; disabled: boolean }) {
  const [state, action] = useActionState<State, FormData>(updateRiskAction.bind(null, appId, riskId), {});
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[140px_1fr_160px_auto] sm:items-end">
      <label className="text-xs text-fg-3">Status
        <select name="status" defaultValue={status} disabled={disabled} className="mt-1 block h-8 w-full rounded-md border border-border bg-bg-2 px-2 text-xs text-fg">
          <option value="open">Open</option><option value="accepted">Accept risk</option><option value="dismissed">Dismiss</option><option value="resolved">Resolved</option>
        </select>
      </label>
      <label className="text-xs text-fg-3">Documented reason {state.fields?.reason && <span className="text-critical">— {state.fields.reason}</span>}
        <input name="reason" defaultValue={reason ?? ""} maxLength={2000} disabled={disabled} className="mt-1 block h-8 w-full rounded-md border border-border bg-bg-2 px-2 text-xs text-fg" placeholder="Required unless re-opening" />
      </label>
      <label className="text-xs text-fg-3">Responsible owner
        <input name="owner" defaultValue={owner ?? ""} maxLength={120} disabled={disabled} className="mt-1 block h-8 w-full rounded-md border border-border bg-bg-2 px-2 text-xs text-fg" />
      </label>
      {!disabled && <SubmitButton size="sm" variant="secondary" pendingText="Saving">Save</SubmitButton>}
      {state.ok && <span className="text-xs text-success sm:col-span-4" role="status">{state.ok}</span>}
      {state.error && <span className="text-xs text-critical sm:col-span-4" role="alert">{state.error}</span>}
    </form>
  );
}

export function ReportRiskForm({ appId }: { appId: string }) {
  const [state, action] = useActionState<State, FormData>(reportRiskAction.bind(null, appId), {});
  return (
    <form action={action} className="space-y-3">
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <Field label="Title" htmlFor="risk-title" error={state.fields?.title}><Input id="risk-title" name="title" maxLength={200} required /></Field>
        <Field label="Severity" htmlFor="risk-sev"><Select id="risk-sev" name="severity" defaultValue="moderate">{["critical", "high", "moderate", "low", "informational"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
      </div>
      <Field label="Description" htmlFor="risk-desc" error={state.fields?.description}><Textarea id="risk-desc" name="description" rows={3} maxLength={4000} /></Field>
      <SubmitButton size="sm" pendingText="Adding…">Add user-reported risk</SubmitButton>
    </form>
  );
}
