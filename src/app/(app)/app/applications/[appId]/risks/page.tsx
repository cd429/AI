import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, listRisks } from "@/lib/data/apps";
import { Card, CardBody, Stat } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";
import { ReportRiskForm, RiskStatusForm } from "@/components/app/risk-forms";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Risk Register" };

const CLASS_LABEL: Record<string, { label: string; tone: "critical" | "warning" | "neutral" | "accent" | "success" }> = {
  confirmed_finding: { label: "Confirmed finding", tone: "critical" },
  potential_risk: { label: "Potential risk", tone: "warning" },
  missing_information: { label: "Missing information", tone: "neutral" },
  user_reported: { label: "User-reported", tone: "accent" },
  verified_vulnerability: { label: "Verified vulnerability", tone: "critical" },
};

export default async function RisksPage({ params, searchParams }: PageProps<"/app/applications/[appId]/risks">) {
  const { appId } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    return { app, risks: await listRisks(tx, appId) };
  });
  if (!data) notFound();
  const { app, risks } = data;
  const status = typeof sp.status === "string" ? sp.status : "open";
  const shown = risks.filter((r) => status === "all" || r.status === status);
  const canReview = can(ctx.role, "review.write");
  const open = risks.filter((r) => r.status === "open");

  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-2">Evidence-based operational rules covering documentation, ownership and configuration hygiene. This is <strong>not</strong> a penetration test, vulnerability scan or security certification.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Open" value={open.length} tone={open.length ? "warning" : "success"} />
        <Stat label="High / critical open" value={open.filter((r) => r.severity === "high" || r.severity === "critical").length} tone={open.some((r) => r.severity === "high" || r.severity === "critical") ? "critical" : "default"} />
        <Stat label="Accepted" value={risks.filter((r) => r.status === "accepted").length} />
        <Stat label="Dismissed" value={risks.filter((r) => r.status === "dismissed").length} />
        <Stat label="Resolved" value={risks.filter((r) => r.status === "resolved").length} tone="success" />
      </div>
      <div className="flex flex-wrap gap-1 text-xs" role="tablist" aria-label="Filter by status">
        {["open", "accepted", "dismissed", "resolved", "all"].map((s) => (
          <Link key={s} href={`?status=${s}`} role="tab" aria-selected={status === s} className={`rounded-md border px-2.5 py-1 ${status === s ? "border-accent bg-accent-soft text-fg" : "border-border text-fg-2 hover:text-fg"}`}>{s}</Link>
        ))}
      </div>
      {risks.length === 0 ? (
        <EmptyState icon={<ShieldCheck />} title="No risks recorded" description="Risks are evaluated each time a snapshot is imported." action={<Link className={buttonVariants()} href={`/app/applications/${app.id}`}>Import snapshot</Link>} />
      ) : shown.length === 0 ? (
        <Card><CardBody className="py-10 text-center text-sm text-fg-3">No {status} risks.</CardBody></Card>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start gap-3 px-4 pt-4">
                <SeverityBadge severity={r.severity} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold">{r.title}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-3">
                    <Badge tone={CLASS_LABEL[r.classification]?.tone ?? "neutral"}>{CLASS_LABEL[r.classification]?.label ?? r.classification}</Badge>
                    <span>Detected {formatDate(r.detected_at)}</span>
                    {r.resolved_at && <span>· Resolved {formatDate(r.resolved_at)}</span>}
                  </div>
                </div>
                <Badge tone={r.status === "open" ? "warning" : r.status === "resolved" ? "success" : "neutral"}>{r.status}</Badge>
              </div>
              <CardBody className="space-y-3">
                <p className="text-sm text-fg-2">{r.description}</p>
                {r.recommendation && <p className="text-sm"><span className="text-fg-3">Recommended next action: </span>{r.recommendation}</p>}
                {r.evidence.length > 0 && <div className="text-xs"><span className="text-fg-3">Evidence: </span>{r.evidence.map((e, i) => <span key={i} className="mr-2 font-mono">{e.path}{e.excerpt ? ` (${e.excerpt})` : ""}</span>)}</div>}
                {r.status_reason && <p className="text-xs text-fg-3">Decision note: {r.status_reason}</p>}
                {canReview && (
                  <details className="border-t border-border pt-3">
                    <summary className="cursor-pointer text-sm font-medium text-accent">Update status</summary>
                    <div className="pt-3"><RiskStatusForm appId={app.id} riskId={r.id} status={r.status} reason={r.status_reason} owner={r.owner} disabled={!canReview} /></div>
                  </details>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {canReview && (
        <details className="rounded-xl border border-border bg-surface px-5 py-4 shadow-[var(--shadow)]">
          <summary className="cursor-pointer text-sm font-medium">Report a risk your team knows about</summary>
          <div className="pt-4"><ReportRiskForm appId={app.id} /></div>
        </details>
      )}
    </div>
  );
}
