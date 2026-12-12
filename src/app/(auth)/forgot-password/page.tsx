"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/app/form-bits";
import { forgotPasswordAction, type FormState } from "../actions";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState<FormState, FormData>(forgotPasswordAction, {});
  return (
    <div>
      <h1 className="text-xl font-semibold">Reset your password</h1>
      <p className="mb-6 mt-1 text-sm text-fg-2">We&apos;ll email you a link that is valid for one hour.</p>
      <form action={action} className="space-y-4" noValidate>
        <FormMessage state={state} />
        <Field label="Email" htmlFor="email" error={state.fields?.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton className="w-full" pendingText="Sending…">Send reset link</SubmitButton>
        <p className="text-center text-xs text-fg-2"><Link href="/login" className="hover:text-fg">Back to sign in</Link></p>
      </form>
    </div>
  );
}
