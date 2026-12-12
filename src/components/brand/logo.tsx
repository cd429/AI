import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";

/** Original geometric mark: an "N" built from two pillars and a diagonal, inside a control frame. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden fill="none">
      <rect x="1.5" y="1.5" width="29" height="29" rx="7" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M9 23V9l14 14V9" stroke="var(--accent)" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" />
      <circle cx="23" cy="9" r="2" fill="var(--cyan)" />
    </svg>
  );
}

export function Logo({ className, showWord = true }: { className?: string; showWord?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-fg", className)}>
      <LogoMark />
      {showWord ? <span className="text-[15px] font-semibold tracking-[0.18em]">{brand.name}</span> : null}
      <span className="sr-only">{brand.name}</span>
    </span>
  );
}
