"use client";

import { useActionState } from "react";
import { Field, Input, Textarea } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "./form-bits";
import { saveOwnershipAction } from "@/app/(app)/app/applications/actions";

type State = { error?: string; ok?: string; fields?: Record<string, string> };
export interface OwnershipValues {
  account_owner: string | null;
  responsible_person: string | null;
  dashboard_url: string | null;
  billing_responsibility: string | null;
  renewal_date: string | null;
  support_contact: string | null;
  recovery_notes: string | null;
  recovery_tested_at: string | null;
}

export function OwnershipForm({ appId, serviceKey, serviceName, initial, disabled }: { appId: string; serviceKey: string; serviceName: string; initial?: OwnershipValues; disabled?: boolean }) {
  const [state, action] = useActionState<State, FormData>(saveOwnershipAction.bind(null, appId), {});
  const f = state.fields ?? {};
  const id = (k: string) => `${serviceKey}-${k}`;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="serviceKey" value={serviceKey} />
      <FormMessage state={state} />
      <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
        <Field label="Account owner" htmlFor={id("o")} error={f.accountOwner}><Input id={id("o")} name="accountOwner" defaultValue={initial?.account_owner ?? ""} placeholder="Who holds the login" /></Field>
        <Field label="Responsible person" htmlFor={id("r")} error={f.responsiblePerson}><Input id={id("r")} name="responsiblePerson" defaultValue={initial?.responsible_person ?? ""} /></Field>
        <Field label={`${serviceName} dashboard URL`} htmlFor={id("d")} error={f.dashboardUrl}><Input id={id("d")} name="dashboardUrl" type="url" defaultValue={initial?.dashboard_url ?? ""} placeholder="https://" /></Field>
        <Field label="Billing responsibility" htmlFor={id("b")} error={f.billingResponsibility}><Input id={id("b")} name="billingResponsibility" defaultValue={initial?.billing_responsibility ?? ""} placeholder="e.g. Company card, founder" /></Field>
        <Field label="Renewal date" htmlFor={id("n")} error={f.renewalDate}><Input id={id("n")} name="renewalDate" type="date" defaultValue={initial?.renewal_date ?? ""} /></Field>
        <Field label="Support contact" htmlFor={id("s")} error={f.supportContact}><Input id={id("s")} name="supportContact" defaultValue={initial?.support_contact ?? ""} /></Field>
        <div className="sm:col-span-2">
          <Field label="Recovery instructions" htmlFor={id("rn")} error={f.recoveryNotes} hint="How to restore or replace this service. Never paste passwords or keys here.">
            <Textarea id={id("rn")} name="recoveryNotes" rows={3} defaultValue={initial?.recovery_notes ?? ""} />
          </Field>
        </div>
        <Field label="Recovery last tested on" htmlFor={id("t")} error={f.recoveryTestedAt} hint="Only fill this in if you actually tested the procedure."><Input id={id("t")} name="recoveryTestedAt" type="date" defaultValue={initial?.recovery_tested_at ?? ""} /></Field>
      </fieldset>
      {!disabled && <SubmitButton size="sm" pendingText="Saving…">Save ownership</SubmitButton>}
    </form>
  );
}
