import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

export function Prose({ markdown, className }: { markdown: string; className?: string }) {
  return <div className={cn("prose-nx max-w-none", className)}><ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown></div>;
}

export function PageIntro({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-16 text-center sm:px-6">
      {eyebrow && <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-accent">{eyebrow}</p>}
      <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      {children && <div className="mx-auto mt-4 max-w-2xl text-pretty text-lg text-fg-2">{children}</div>}
    </div>
  );
}

export function DraftNotice({ children }: { children?: React.ReactNode }) {
  return (
    <div role="note" className="mb-8 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-fg">
      <strong className="text-warning">DRAFT — not legal advice.</strong> {children ?? "This document is a working draft prepared for a pre-launch product. It has not been reviewed by a lawyer and is not yet in effect. It will be finalised before commercial launch."}
    </div>
  );
}
