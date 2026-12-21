"use client";
import { STATE_HELP, STATE_LABEL } from "./format";

export function StateBadge({ state }: { state: string }) {
  return (
    <span className={`badge ${state}`} title={STATE_HELP[state]}>
      <span className="dot" aria-hidden />
      {STATE_LABEL[state] ?? state}
    </span>
  );
}
export function TypeBadge({ type }: { type: string }) {
  const label = type === "official" ? "Official" : type === "publisher" ? "Publisher" : type === "community" ? "Community lead" : type === "reference" ? "Reference" : type;
  return <span className={`badge ${type}`}>{label}</span>;
}
export function TrainingBadge() {
  return (
    <span className="badge training" title="Synthetic Harbor County scenario. Every record is fictional.">
      Training • Fictional
    </span>
  );
}
export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <span className="row" role="status">
      <span className="spinner" aria-hidden />
      <span className="meta">{label}</span>
    </span>
  );
}
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="notice err" role="alert">
      {msg} {onRetry && <button className="btn sm" onClick={onRetry} style={{ marginLeft: 8 }}>Retry</button>}
    </div>
  );
}
