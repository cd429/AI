import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "border-border bg-surface-2 text-fg-2",
  accent: "border-transparent bg-accent-soft text-accent",
  success: "border-transparent bg-success-soft text-success",
  warning: "border-transparent bg-warning-soft text-warning",
  critical: "border-transparent bg-critical-soft text-critical",
  outline: "border-border text-fg-2",
} as const;

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium leading-4", tones[tone], className)} {...props} />;
}

export const SEVERITY_TONE = {
  critical: "critical",
  high: "critical",
  moderate: "warning",
  low: "neutral",
  informational: "neutral",
} as const;

export function SeverityBadge({ severity }: { severity: keyof typeof SEVERITY_TONE }) {
  return <Badge tone={SEVERITY_TONE[severity]} className="min-w-[4.5rem] justify-center capitalize">{severity === "informational" ? "Info" : severity}</Badge>;
}

export function EvidenceBadge({ classification }: { classification: string }) {
  const map: Record<string, { tone: keyof typeof tones; label: string; title: string }> = {
    confirmed: { tone: "success", label: "Confirmed", title: "Declared or configured in the repository" },
    inferred: { tone: "warning", label: "Inferred", title: "Reasoned from indirect repository evidence; not confirmed" },
    user_confirmed: { tone: "accent", label: "User-confirmed", title: "Confirmed by a member of your organisation" },
    rejected: { tone: "neutral", label: "Rejected", title: "Marked incorrect by a member of your organisation" },
    unverified: { tone: "neutral", label: "Unverified", title: "Not verified" },
    unknown: { tone: "neutral", label: "Unknown", title: "Unknown" },
  };
  const m = map[classification] ?? map.unknown;
  return <Badge tone={m.tone} title={m.title}>{m.label}</Badge>;
}
