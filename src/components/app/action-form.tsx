"use client";

import { useActionState } from "react";
import { FormMessage } from "./form-bits";

type State = { error?: string; ok?: string };

/** A form bound to a server action that returns { error | ok }, with an inline status message. */
export function ActionForm({ action, children, className, resetOnOk }: { action: (prev: State, fd: FormData) => Promise<State>; children: React.ReactNode; className?: string; resetOnOk?: boolean }) {
  const [state, formAction] = useActionState<State, FormData>(action, {});
  return (
    <form action={formAction} className={className} key={resetOnOk && state.ok ? state.ok + Math.random() : undefined}>
      <div className="mb-3 empty:hidden"><FormMessage state={state} /></div>
      {children}
    </form>
  );
}
