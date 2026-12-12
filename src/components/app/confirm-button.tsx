"use client";

import { useRef } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

/** A submit button that asks for confirmation in an accessible native dialog. */
export function ConfirmSubmit({ title, description, confirmLabel = "Confirm", children, formAction, ...props }: ButtonProps & { title: string; description: string; confirmLabel?: string; formAction?: (fd: FormData) => void | Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button type="button" {...props} onClick={() => ref.current?.showModal()}>{children}</Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,420px)] rounded-lg border border-border bg-surface p-0 text-fg backdrop:bg-black/60">
        <div className="p-5">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-2 text-sm text-fg-2">{description}</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>Cancel</Button>
          <Button type="submit" variant={props.variant === "danger" ? "danger" : "primary"} formAction={formAction} onClick={() => setTimeout(() => ref.current?.close(), 0)}>{confirmLabel}</Button>
        </div>
      </dialog>
    </>
  );
}
