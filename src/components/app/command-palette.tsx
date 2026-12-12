"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Command {
  id: string;
  label: string;
  group: string;
  href: string;
  keywords?: string;
}

export function CommandPalette({ commands }: { commands: Command[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("nx:open-command", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("nx:open-command", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      setTimeout(() => {
        setQ("");
        setIndex(0);
        input.current?.focus();
      }, 0);
    } else dialog.current?.close();
  }, [open]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? commands.filter((c) => `${c.label} ${c.group} ${c.keywords ?? ""}`.toLowerCase().includes(s)) : commands;
    return list.slice(0, 30);
  }, [q, commands]);

  const go = (c: Command | undefined) => {
    if (!c) return;
    setOpen(false);
    router.push(c.href);
  };

  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === dialog.current && setOpen(false)}
      aria-label="Command palette"
      className="mx-auto mt-[12vh] w-[min(92vw,560px)] rounded-lg border border-border bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="size-4 text-fg-3" aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(results[index]);
            }
          }}
          placeholder="Search applications and pages…"
          className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-3"
          role="combobox"
          aria-expanded="true"
          aria-controls="nx-command-list"
          aria-activedescendant={results[index] ? `cmd-${results[index].id}` : undefined}
        />
        <kbd className="rounded border border-border px-1.5 font-mono text-[10px] text-fg-3">ESC</kbd>
      </div>
      <ul id="nx-command-list" role="listbox" className="max-h-80 overflow-y-auto p-1.5">
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-fg-3">No matches.</li>}
        {results.map((c, i) => (
          <li
            key={c.id}
            id={`cmd-${c.id}`}
            role="option"
            aria-selected={i === index}
            onMouseEnter={() => setIndex(i)}
            onClick={() => go(c)}
            className={cn("flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm", i === index && "bg-surface-2")}
          >
            <span>{c.label}</span>
            <span className="flex items-center gap-2 text-xs text-fg-3">{c.group}{i === index && <CornerDownLeft className="size-3" />}</span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

export function CommandTrigger() {
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("nx:open-command"))}
      className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-fg-3 hover:border-border-strong hover:text-fg-2"
      aria-label="Open search (Ctrl+K)"
    >
      <Search className="size-3.5" />
      <span className="flex-1 text-left">Search or jump to…</span>
      <kbd className="rounded border border-border px-1 font-mono text-[10px]">⌘K</kbd>
    </button>
  );
}
