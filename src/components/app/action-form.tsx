"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormMessage } from "./form-bits";

type State = { error?: string; ok?: string };

/** A form bound to a server action that returns { error | ok }, with an inline status message. */
export function ActionForm({ action, children, className, resetOnOk }: { action: (prev: State, fd: FormData) => Promise<State>; children: React.ReactNode; className?: string; resetOnOk?: boolean }) {
  const [state, formAction] = useActionState<State, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state.ok) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form ref={ref} action={formAction} className={className}>
      <div className="mb-3 empty:hidden"><FormMessage state={state} /></div>
      {children}
    </form>
  );
}
