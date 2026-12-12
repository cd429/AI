"use client";

import { useActionState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { contactAction } from "./actions";

export function ContactForm({ topic }: { topic: string }) {
  const [state, action] = useActionState(contactAction, {});
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name (optional)" htmlFor="c-name"><Input id="c-name" name="name" maxLength={120} autoComplete="name" /></Field>
        <Field label="Email" htmlFor="c-email"><Input id="c-email" name="email" type="email" required autoComplete="email" /></Field>
      </div>
      <Field label="Topic" htmlFor="c-topic">
        <Select id="c-topic" name="topic" defaultValue={topic}>
          <option value="general">General question</option><option value="sales">Sales / Enterprise</option><option value="support">Support</option><option value="security">Security</option><option value="privacy">Privacy</option>
        </Select>
      </Field>
      <Field label="Message" htmlFor="c-msg"><Textarea id="c-msg" name="message" required minLength={10} maxLength={5000} rows={6} /></Field>
      <div className="hidden" aria-hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <p className="text-xs text-fg-3">Please don&apos;t include passwords, API keys or other secrets.</p>
      <SubmitButton>Send message</SubmitButton>
    </form>
  );
}
