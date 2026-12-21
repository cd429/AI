/** One vocabulary for source outcomes, shared by Search, Vision and the Board. */
export type CoverageKind = "checked" | "running" | "failed" | "not-checked";

const CHECKED = new Set(["complete", "refreshed", "stale", "cached", "local index", "local fixture", "zero"]);
const FAILED = new Set(["error", "failed", "timeout", "rate-limited", "denied", "partial-error"]);
const RUNNING = new Set(["querying", "queued", "running"]);

export function coverageKind(status: string): CoverageKind {
  if (CHECKED.has(status)) return "checked";
  if (RUNNING.has(status)) return "running";
  if (FAILED.has(status)) return "failed";
  return "not-checked";
}

export function coverageSummary(rows: { status: string }[]) {
  const n = { checked: 0, running: 0, failed: 0, "not-checked": 0 } as Record<CoverageKind, number>;
  for (const r of rows) n[coverageKind(r.status)]++;
  return n;
}
