import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileWarning, Upload } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, getSnapshot, latestSnapshots, listOwnership, listReviews, listSnapshots } from "@/lib/data/apps";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, EvidenceBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { Table, Td, Th } from "@/components/ui/table";
import { buttonVariants } from "@/components/ui/button";
import { FindingReview } from "@/components/app/finding-review";
import { OwnershipForm } from "@/components/app/ownership-form";
import { formatDate } from "@/lib/utils";
import type { TechnologyFinding } from "@/engine/types";

export const metadata: Metadata = { title: "Application Blueprint" };

const CATEGORY_LABELS: Record<string, string> = {
  framework: "Frameworks", language: "Languages", runtime: "Runtime", hosting: "Hosting", database: "Databases", orm: "ORM",
  auth: "Authentication", payments: "Payments", email: "Email", ai_provider: "AI providers", external_api: "External APIs",
  storage: "Storage", analytics: "Analytics", monitoring: "Monitoring", background_jobs: "Background jobs", testing: "Testing",
  ci_cd: "CI/CD", ui: "UI", cache: "Cache", validation: "Validation",
};

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader title={title} description={description} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function Evidence({ f }: { f: TechnologyFinding }) {
  const e = f.evidence[0];
  if (!e) return <span className="text-fg-3">—</span>;
  return (
    <span className="font-mono text-[11px] text-fg-2" title={f.evidence.map((x) => `${x.path}${x.line ? `:${x.line}` : ""}${x.excerpt ? `  ${x.excerpt}` : ""}`).join("\n")}>
      {e.path}{e.line ? `:${e.line}` : ""}
      {e.excerpt && <span className="block text-fg-3">{e.excerpt}</span>}
      {f.evidence.length > 1 && <span className="text-fg-3"> +{f.evidence.length - 1} more</span>}
    </span>
  );
}

export default async function BlueprintPage({ params, searchParams }: PageProps<"/app/applications/[appId]/blueprint">) {
  const { appId } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    const snapshotId = typeof sp.snapshot === "string" ? sp.snapshot : null;
    const snap = snapshotId ? await getSnapshot(tx, appId, snapshotId) : (await latestSnapshots(tx, appId, 1))[0] ?? null;
    return { app, snap, snapshots: await listSnapshots(tx, appId), reviews: await listReviews(tx, appId), ownership: await listOwnership(tx, appId) };
  });
  if (!data) notFound();
  const { app, snap, snapshots, reviews, ownership } = data;
  if (!snap) {
    return <EmptyState icon={<Upload />} title="No blueprint yet" description="Import a repository snapshot to generate the application blueprint." action={<Link href={`/app/applications/${app.id}`} className={buttonVariants()}>Import snapshot</Link>} />;
  }
  const b = snap.blueprint;
  const canReview = can(ctx.role, "review.write");
  const canWrite = can(ctx.role, "app.write");
  const byCat = new Map<string, TechnologyFinding[]>();
  for (const t of b.technologies) byCat.set(t.category, [...(byCat.get(t.category) ?? []), t]);
  const status = (t: TechnologyFinding) => reviews.get(t.key)?.status;
  const services = b.technologies.filter((t) => ["hosting", "database", "auth", "payments", "email", "ai_provider", "storage", "background_jobs", "monitoring", "external_api", "cache"].includes(t.category) && t.technology !== "vercel_cron");
  const ownershipMap = new Map(ownership.map((o) => [o.service_key, o]));
  const apis = b.routes.filter((r) => r.kind === "api");
  const pages = b.routes.filter((r) => r.kind === "page");
  const toc = [["summary", "Summary"], ["stack", "Technology stack"], ["infrastructure", "Infrastructure"], ["auth-billing", "Auth & billing"], ["structure", "Structure"], ["environment", "Environment"], ["data", "Data"], ["deployment", "Deployment"], ["dependencies", "Dependencies"], ["ownership", "Ownership"], ["warnings", "Import notes"]];

  return (
    <div className="grid gap-6 lg:grid-cols-[180px_1fr]">
      <aside className="hidden lg:block">
        <nav aria-label="Blueprint sections" className="sticky top-20 space-y-0.5 text-xs">
          {toc.map(([id, label]) => <a key={id} href={`#${id}`} className="block rounded px-2 py-1 text-fg-2 hover:bg-surface hover:text-fg">{label}</a>)}
        </nav>
      </aside>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form className="flex items-center gap-2 text-xs">
            <label htmlFor="snapshot" className="text-fg-3">Snapshot</label>
            <select id="snapshot" name="snapshot" defaultValue={snap.id} className="h-8 rounded-md border border-border bg-surface px-2 text-fg">
              {snapshots.map((s) => <option key={s.id} value={s.id}>#{s.sequence} — {s.label}</option>)}
            </select>
            <button className={buttonVariants({ variant: "secondary", size: "sm" })}>View</button>
          </form>
          <div className="flex items-center gap-3 text-xs text-fg-3">
            <span>NX Blueprint {b.engine.version} · {formatDate(b.generatedAt, true)}</span>
            <a href={`/api/applications/${app.id}/export?kind=blueprint&snapshot=${snap.id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}><Download />JSON</a>
          </div>
        </div>

        <Section id="summary" title="Executive summary" description="Generated deterministically from repository evidence. No AI involved.">
          <p className="text-sm leading-relaxed text-fg-2">{b.summary}</p>
          {app.description && <p className="mt-3 border-t border-border pt-3 text-sm text-fg-2"><span className="text-fg-3">Owner&apos;s description: </span>{app.description}</p>}
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div><div className="text-fg-3">Files analysed</div><div className="font-mono">{b.archive.analyzedFileCount} / {b.archive.fileCount}</div></div>
            <div><div className="text-fg-3">Package manager</div><div className="font-mono">{b.packageManager ?? "unknown"}</div></div>
            <div><div className="text-fg-3">Languages</div><div className="font-mono">{b.languages.slice(0, 3).map((l) => l.name).join(", ") || "—"}</div></div>
            <div><div className="text-fg-3">Archive SHA-256</div><div className="truncate font-mono" title={b.archive.sha256}>{b.archive.sha256.slice(0, 16)}…</div></div>
          </div>
        </Section>

        <Section id="stack" title="Technology stack" description="Confirmed = declared or configured in the repository. Inferred = indirect evidence. Neither proves the service is deployed.">
          <Table>
            <thead><tr><Th>Technology</Th><Th>Category</Th><Th>Evidence</Th><Th>Method</Th><Th>Confidence</Th><Th>Status</Th><Th><span className="sr-only">Review</span></Th></tr></thead>
            <tbody>
              {[...byCat.entries()].flatMap(([cat, list]) =>
                list.map((t) => (
                  <tr key={t.key} className={status(t) === "rejected" ? "opacity-50" : undefined}>
                    <Td><div className="font-medium">{t.name}</div>{t.description && <div className="text-xs text-fg-3">{t.description}</div>}</Td>
                    <Td className="text-xs text-fg-2">{CATEGORY_LABELS[cat] ?? cat}</Td>
                    <Td><Evidence f={t} /></Td>
                    <Td className="font-mono text-[11px] text-fg-3">{t.method.replace(/_/g, " ")}</Td>
                    <Td className="text-xs">{t.confidence}</Td>
                    <Td><EvidenceBadge classification={status(t) ?? t.classification} /></Td>
                    <Td><FindingReview appId={app.id} findingKey={t.key} status={status(t)} canReview={canReview} /></Td>
                  </tr>
                )),
              )}
            </tbody>
          </Table>
        </Section>

        <Section id="infrastructure" title="Infrastructure" description="Hosting, data stores and external providers">
          <div className="grid gap-3 md:grid-cols-2">
            {["hosting", "database", "storage", "cache", "ai_provider", "email", "background_jobs", "monitoring", "analytics", "external_api"].map((cat) => (
              <div key={cat} className="rounded-md border border-border p-3">
                <div className="text-xs text-fg-3">{CATEGORY_LABELS[cat]}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(byCat.get(cat) ?? []).length ? (byCat.get(cat) ?? []).map((t) => <Badge key={t.key} tone={t.classification === "confirmed" ? "outline" : "warning"}>{t.name}{t.classification === "inferred" ? " (inferred)" : ""}</Badge>) : <span className="text-xs text-fg-3">None detected</span>}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section id="auth-billing" title="Authentication & billing">
          <div className="grid gap-4 md:grid-cols-2 text-sm">
            <div>
              <h3 className="mb-1 text-xs font-medium text-fg-3">Authentication</h3>
              {(byCat.get("auth") ?? []).length ? <ul className="space-y-1">{byCat.get("auth")!.map((t) => <li key={t.key}>{t.name} <span className="font-mono text-xs text-fg-3">{t.evidence[0]?.path}</span></li>)}</ul> : <p className="text-fg-3">No authentication library detected. Authentication may be custom or handled elsewhere.</p>}
              {b.configFiles.filter((c) => c.kind === "edge_middleware").map((c) => <p key={c.path} className="mt-1 text-xs text-fg-2">Request middleware: <code className="font-mono">{c.path}</code></p>)}
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-fg-3">Billing</h3>
              {(byCat.get("payments") ?? []).length ? <ul className="space-y-1">{byCat.get("payments")!.map((t) => <li key={t.key}>{t.name} <span className="font-mono text-xs text-fg-3">{t.evidence[0]?.path}</span></li>)}</ul> : <p className="text-fg-3">No payment integration detected.</p>}
              {apis.filter((r) => /webhook|billing|checkout|stripe/i.test(r.path)).map((r) => <p key={r.file} className="mt-1 font-mono text-xs text-fg-2">{r.methods.join(",")} {r.path}</p>)}
            </div>
          </div>
        </Section>

        <Section id="structure" title="Application structure" description={`${pages.length} pages, ${apis.length} API routes, ${b.routes.filter((r) => r.kind === "server_action").length} server action modules`}>
          <div className="grid gap-4 lg:grid-cols-3">
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">Top-level directories</h3>
              <ul className="space-y-1 font-mono text-xs">{b.topDirectories.map((d) => <li key={d.name} className="flex justify-between"><span>{d.name}{d.name === "(root)" ? "" : "/"}</span><span className="text-fg-3">{d.files}</span></li>)}</ul>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">API routes</h3>
              <ul className="space-y-1 font-mono text-xs">{apis.length ? apis.map((r) => <li key={r.file} title={r.file}><span className="text-cyan">{r.methods.join(",") || "*"}</span> {r.path}</li>) : <li className="text-fg-3">None detected</li>}</ul>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">Pages</h3>
              <ul className="max-h-64 space-y-1 overflow-y-auto font-mono text-xs">{pages.length ? pages.map((r) => <li key={r.file} title={r.file}>{r.path}</li>) : <li className="text-fg-3">None detected</li>}</ul>
            </div>
          </div>
        </Section>

        <Section id="environment" title="Environment configuration" description="Variable names only. Values are never read or stored.">
          {b.envVars.length === 0 ? <p className="text-sm text-fg-3">No environment variables detected.</p> : (
            <Table>
              <thead><tr><Th>Name</Th><Th>Documented in</Th><Th>Referenced in</Th><Th>Flags</Th></tr></thead>
              <tbody>
                {b.envVars.map((e) => (
                  <tr key={e.name}>
                    <Td className="font-mono text-xs">{e.name}</Td>
                    <Td className="font-mono text-[11px] text-fg-2">{e.documentedIn.join(", ") || <span className="text-warning">not documented</span>}</Td>
                    <Td className="font-mono text-[11px] text-fg-3">{e.referencedIn.slice(0, 2).join(", ")}{e.referencedIn.length > 2 ? ` +${e.referencedIn.length - 2}` : ""}</Td>
                    <Td className="space-x-1">{e.isPublic && <Badge tone="warning">browser-exposed</Badge>}{e.looksSecret && <Badge>secret</Badge>}{e.platformProvided && <Badge tone="outline">platform</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section id="data" title="Data architecture" description={`${b.database.tables.length} tables from ${b.database.migrationFiles.length} migration/schema files`}>
          {b.database.tables.length === 0 ? <p className="text-sm text-fg-3">No table definitions found in SQL migrations, Prisma or Drizzle schemas.</p> : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {b.database.tables.map((t) => (
                <div key={`${t.schema ?? ""}.${t.name}`} className="rounded-md border border-border">
                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                    <span className="font-mono text-sm">{t.name}</span>
                    <Badge tone="outline">{t.source.replace("_", " ")}</Badge>
                  </div>
                  <ul className="px-3 py-2 font-mono text-[11px]">
                    {t.columns.slice(0, 12).map((c) => <li key={c.name} className="flex justify-between gap-2"><span>{c.name}</span><span className="truncate text-fg-3">{c.type}</span></li>)}
                    {t.columns.length > 12 && <li className="text-fg-3">+{t.columns.length - 12} more</li>}
                  </ul>
                  <div className="border-t border-border px-3 py-1.5 text-[11px] text-fg-3">
                    {t.references.length ? <>references {t.references.join(", ")} · </> : null}<span className="font-mono">{t.path}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section id="deployment" title="Deployment">
          <div className="grid gap-4 md:grid-cols-3 text-sm">
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">Configuration files</h3>
              <ul className="space-y-1.5">{b.configFiles.length ? b.configFiles.map((c) => <li key={c.path}><code className="font-mono text-xs">{c.path}</code>{c.notes.length > 0 && <div className="text-xs text-fg-3">{c.notes.join("; ")}</div>}</li>) : <li className="text-fg-3">None</li>}</ul>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">CI/CD workflows</h3>
              <ul className="space-y-1.5">{b.workflows.length ? b.workflows.map((w) => <li key={w.path}>{w.name}{w.mentionsDeploy && <Badge tone="accent" className="ml-1">deploys</Badge>}<div className="font-mono text-[11px] text-fg-3">{w.path} · {w.triggers.join(", ")}</div></li>) : <li className="text-fg-3">None</li>}</ul>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-fg-3">Package scripts</h3>
              <ul className="space-y-1 font-mono text-[11px]">{b.scripts.length ? b.scripts.slice(0, 15).map((s) => <li key={s.manifestPath + s.name}><span className="text-cyan">{s.name}</span> <span className="text-fg-3">{s.command}</span></li>) : <li className="text-fg-3">None</li>}</ul>
              <p className="mt-3 text-xs text-fg-3">Documented in: {b.docs.filter((d) => d.mentions.deployment).map((d) => d.path).join(", ") || "no documentation mentions deployment"}</p>
            </div>
          </div>
        </Section>

        <Section id="dependencies" title="Dependencies" description={`${b.dependencies.length} direct dependencies. Vulnerability and latest-version data are not checked yet.`}>
          <Table>
            <thead><tr><Th>Package</Th><Th>Declared</Th><Th>Installed (lockfile)</Th><Th>Type</Th><Th>License</Th><Th>Manifest</Th></tr></thead>
            <tbody>
              {b.dependencies.map((d) => (
                <tr key={d.manifestPath + d.name}>
                  <Td className="font-mono text-xs">{d.name}</Td>
                  <Td className="font-mono text-xs">{d.declaredRange}</Td>
                  <Td className="font-mono text-xs text-fg-2">{d.installedVersion ?? "—"}</Td>
                  <Td className="text-xs">{d.kind}</Td>
                  <Td className="text-xs text-fg-2">{d.license ?? "—"}</Td>
                  <Td className="font-mono text-[11px] text-fg-3">{d.manifestPath}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>

        <Section id="ownership" title="Operational ownership" description="Entered by your team. Stored separately from automated findings and used in recovery packages.">
          {services.length === 0 ? <p className="text-sm text-fg-3">No external services detected.</p> : (
            <div className="space-y-2">
              {services.map((s) => {
                const o = ownershipMap.get(s.technology);
                return (
                  <details key={s.key} className="rounded-md border border-border">
                    <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-sm">
                      <span className="flex items-center gap-2">{s.name}<span className="text-xs text-fg-3">{CATEGORY_LABELS[s.category]}</span></span>
                      {o?.account_owner ? <Badge tone="accent">User-entered · {o.account_owner}</Badge> : <Badge tone="warning">Owner not recorded</Badge>}
                    </summary>
                    <div className="border-t border-border p-3">
                      <OwnershipForm appId={app.id} serviceKey={s.technology} serviceName={s.name} initial={o} disabled={!canWrite} />
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </Section>

        <Section id="warnings" title="Import notes" description="What the safe importer skipped or excluded">
          {b.excludedSensitiveFiles.length > 0 && (
            <div className="mb-3 flex gap-2 rounded-md border border-critical/40 bg-critical-soft p-3 text-sm text-critical">
              <FileWarning className="mt-0.5 size-4 shrink-0" />
              <div>Potentially sensitive files were present and excluded without being read: <span className="font-mono text-xs">{b.excludedSensitiveFiles.join(", ")}</span></div>
            </div>
          )}
          {b.warnings.length === 0 ? <p className="text-sm text-fg-3">No warnings.</p> : (
            <ul className="space-y-1 text-xs text-fg-2">{b.warnings.slice(0, 50).map((w, i) => <li key={i}><span className="font-mono text-fg-3">{w.code}</span> {w.message} {w.path && <span className="font-mono">{w.path}</span>}</li>)}</ul>
          )}
        </Section>
      </div>
    </div>
  );
}
