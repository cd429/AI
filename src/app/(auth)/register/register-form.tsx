"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { registerAction, type FormState } from "../actions";

export function RegisterForm() {
  const [state, action] = useActionState<FormState, FormData>(registerAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="Name" htmlFor="name" error={state.fields?.name}>
        <Input id="name" name="name" autoComplete="name" required />
      </Field>
      <Field label="Work email" htmlFor="email" error={state.fields?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" htmlFor="password" error={state.fields?.password} hint="At least 10 characters.">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </Field>
      <label className="flex items-start gap-2 text-xs text-fg-2">
        <input type="checkbox" name="accept" className="mt-0.5 accent-[var(--accent)]" required />
        <span>
          I agree to the draft <Link href="/legal/terms" className="text-accent hover:underline">Terms</Link> and{" "}
          <Link href="/legal/privacy" className="text-accent hover:underline">Privacy Policy</Link>.
        </span>
      </label>
      {state.fields?.accept ? <p className="text-xs text-critical" role="alert">{state.fields.accept}</p> : null}
      <SubmitButton className="w-full" pendingText="Creating account…">Create account</SubmitButton>
      <p className="text-center text-xs text-fg-2">
        Already have an account? <Link href="/login" className="text-accent hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
