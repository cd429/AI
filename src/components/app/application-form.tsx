"use client";

import { useActionState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { APP_ICONS } from "@/components/app/app-icon";

type State = { error?: string; ok?: string; fields?: Record<string, string> };

export interface AppFormValues {
  name: string;
  description: string;
  icon: string;
  productionUrl: string | null;
  repositoryUrl: string | null;
  primaryBranch: string;
  environment: string;
  ownerName: string | null;
  deploymentProvider: string | null;
  databaseProvider: string | null;
  contextInstructions: string;
}

export function ApplicationForm({ action, initial, submitLabel, disabled }: { action: (prev: State, fd: FormData) => Promise<State>; initial?: Partial<AppFormValues>; submitLabel: string; disabled?: boolean }) {
  const [state, formAction] = useActionState<State, FormData>(action, {});
  const f = state.fields ?? {};
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <fieldset disabled={disabled} className="grid gap-4 md:grid-cols-2">
        <Field label="Application name" htmlFor="name" error={f.name}>
          <Input id="name" name="name" defaultValue={initial?.name} required maxLength={120} />
        </Field>
        <Field label="Icon" htmlFor="icon">
          <Select id="icon" name="icon" defaultValue={initial?.icon ?? "box"}>
            {Object.keys(APP_ICONS).map((k) => <option key={k} value={k}>{k}</option>)}
          </Select>
        </Field>
        <div className="md:col-span-2">
          <Field label="Description" htmlFor="description" error={f.description} hint="What the application does, in a sentence or two.">
            <Textarea id="description" name="description" defaultValue={initial?.description} maxLength={2000} rows={3} />
          </Field>
        </div>
        <Field label="Production URL" htmlFor="productionUrl" error={f.productionUrl}>
          <Input id="productionUrl" name="productionUrl" type="url" placeholder="https://app.example.com" defaultValue={initial?.productionUrl ?? ""} />
        </Field>
        <Field label="Repository URL" htmlFor="repositoryUrl" error={f.repositoryUrl} hint="Recorded for reference. NEXAVRYN does not access it yet.">
          <Input id="repositoryUrl" name="repositoryUrl" type="url" placeholder="https://github.com/acme/app" defaultValue={initial?.repositoryUrl ?? ""} />
        </Field>
        <Field label="Primary branch" htmlFor="primaryBranch" error={f.primaryBranch}>
          <Input id="primaryBranch" name="primaryBranch" defaultValue={initial?.primaryBranch ?? "main"} />
        </Field>
        <Field label="Environment" htmlFor="environment">
          <Select id="environment" name="environment" defaultValue={initial?.environment ?? "production"}>
            {["production", "staging", "development", "preview"].map((e) => <option key={e} value={e}>{e}</option>)}
          </Select>
        </Field>
        <Field label="Application owner" htmlFor="ownerName" error={f.ownerName} hint="The person responsible for this application.">
          <Input id="ownerName" name="ownerName" defaultValue={initial?.ownerName ?? ""} />
        </Field>
        <Field label="Deployment provider (as you know it)" htmlFor="deploymentProvider" error={f.deploymentProvider}>
          <Input id="deploymentProvider" name="deploymentProvider" placeholder="e.g. Vercel" defaultValue={initial?.deploymentProvider ?? ""} />
        </Field>
        <Field label="Database provider (as you know it)" htmlFor="databaseProvider" error={f.databaseProvider}>
          <Input id="databaseProvider" name="databaseProvider" placeholder="e.g. Supabase" defaultValue={initial?.databaseProvider ?? ""} />
        </Field>
        <div className="md:col-span-2">
          <Field label="Founder instructions for AI coding assistants" htmlFor="contextInstructions" error={f.contextInstructions} hint="Included in generated CLAUDE.md / AGENTS.md files. Do not paste secrets.">
            <Textarea id="contextInstructions" name="contextInstructions" defaultValue={initial?.contextInstructions} rows={4} maxLength={8000} placeholder="e.g. Never change the billing webhook without tests. Use server actions for mutations." />
          </Field>
        </div>
      </fieldset>
      {!disabled && <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>}
    </form>
  );
}
