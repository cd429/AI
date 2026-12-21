/** Time formatting that always names the timezone and never invents precision. */
export function fmtTime(iso: string | null | undefined, tz: string, precision: string = "exact"): string {
  if (!iso) return "Time unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Time unknown";
  if (precision === "date" || precision === "date-only" || precision === "day") {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric" }).format(d) + " (date only)";
  }
  const s = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);
  return precision === "approximate" || precision === "approx" ? `about ${s}` : s;
}
export function fmtShort(iso: string | null | undefined, tz: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
export function rel(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "never";
  const s = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  const a = Math.abs(s);
  const f = a < 60 ? `${a}s` : a < 3600 ? `${Math.round(a / 60)}m` : a < 86400 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86400)}d`;
  return s >= 0 ? `${f} ago` : `in ${f}`;
}
export const STATE_LABEL: Record<string, string> = {
  corroborated: "Corroborated",
  reported: "Reported",
  disputed: "Disputed",
  unverified: "Unverified lead",
  corrected: "Corrected",
  retracted: "Retracted",
  official: "Official",
};
export const STATE_HELP: Record<string, string> = {
  corroborated: "At least two independent source families support it. Syndicated copies count once.",
  reported: "A source reports it. Not yet independently corroborated.",
  disputed: "Sources disagree on at least one material point.",
  unverified: "A lead that has not been checked. Unverified does not mean false.",
  corrected: "A later record corrected an earlier one. History is kept.",
  retracted: "The publisher withdrew it. Kept visible for the record, excluded from counts.",
};
