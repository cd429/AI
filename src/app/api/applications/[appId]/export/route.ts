import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { requireOrg, can, hasFeature } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { attachment } from "@/lib/http";
import { getApplication, getSnapshot, latestSnapshots, listChanges } from "@/lib/data/apps";
import { buildContextInput, buildRecoveryInput, toChangeRecord } from "@/lib/data/exports";
import { CONTEXT_SECTIONS, renderContext, type ContextSectionId } from "@/engine/context";
import { buildRecoveryData, renderRecoveryHtml, renderRecoveryMarkdown } from "@/engine/recovery";
import { compareBlueprints } from "@/engine/delta";
import { renderChangeReportJson, renderChangeReportMarkdown } from "@/engine/report";
import { rateLimit } from "@/lib/rate-limit";

const query = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("blueprint"), snapshot: z.uuid().optional() }),
  z.object({ kind: z.literal("context"), snapshot: z.uuid().optional(), format: z.enum(["claude", "agents", "markdown", "json"]).default("claude"), sections: z.string().optional() }),
  z.object({ kind: z.literal("recovery"), snapshot: z.uuid().optional(), format: z.enum(["markdown", "json", "html"]).default("markdown") }),
  z.object({ kind: z.literal("changes"), base: z.uuid(), target: z.uuid(), format: z.enum(["markdown", "json"]).default("markdown") }),
]);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "app";

export async function GET(request: Request, { params }: RouteContext<"/api/applications/[appId]/export">) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  const ctx = await requireOrg();
  if (!can(ctx.role, "export.create")) return Response.json({ error: "Forbidden." }, { status: 403 });
  const { appId } = await params;
  const sp = new URL(request.url).searchParams;
  const raw: Record<string, string> = Object.fromEntries(sp);
  if (sp.getAll("sections").length > 1) raw.sections = sp.getAll("sections").join(",");
  const parsed = query.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid export request." }, { status: 400 });
  if (!(await rateLimit(`export:${user.id}`, 60, 600))) return Response.json({ error: "Too many exports. Try again shortly." }, { status: 429 });
  const q = parsed.data;
  if (q.kind === "recovery" && !hasFeature(ctx, "recoveryPackages")) return Response.json({ error: `Recovery packages are not included in the ${ctx.plan.name} plan.` }, { status: 402 });
  if (q.kind === "context" && !hasFeature(ctx, "contextExports")) return Response.json({ error: `Context exports are not included in the ${ctx.plan.name} plan.` }, { status: 402 });

  const result = await withUser(user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    const record = async (kind: string, format: string, snapshotId: string | null, sections: string[] = []) => {
      await tx.query(
        "insert into exports (organization_id, application_id, snapshot_id, kind, format, sections, created_by) values ($1, $2, $3, $4, $5, $6, $7)",
        [ctx.org.id, app.id, snapshotId, kind, format, sections, user.id],
      );
    };
    if (q.kind === "changes") {
      const base = await getSnapshot(tx, app.id, q.base);
      const target = await getSnapshot(tx, app.id, q.target);
      if (!base || !target) return null;
      const stored = await listChanges(tx, app.id, base.id, target.id);
      const changes = stored.length
        ? stored.map((c) => ({ ...toChangeRecord(c), reviewStatus: c.review_status, note: c.note }))
        : compareBlueprints(base.blueprint, target.blueprint);
      const input = {
        application: app.name,
        base: { id: base.id, label: `#${base.sequence} ${base.label}`, createdAt: new Date(base.created_at).toISOString() },
        target: { id: target.id, label: `#${target.sequence} ${target.label}`, createdAt: new Date(target.created_at).toISOString() },
        changes,
      };
      await record("changes", q.format, target.id);
      const name = `${slug(app.name)}-changes-${base.sequence}-to-${target.sequence}`;
      return q.format === "json"
        ? attachment(`${name}.json`, renderChangeReportJson(input), "application/json")
        : attachment(`${name}.md`, renderChangeReportMarkdown(input), "text/markdown");
    }
    const snap = q.snapshot ? await getSnapshot(tx, app.id, q.snapshot) : (await latestSnapshots(tx, app.id, 1))[0];
    if (!snap) return null;
    if (q.kind === "blueprint") {
      await record("blueprint", "json", snap.id);
      return attachment(`${slug(app.name)}-blueprint-${snap.sequence}.json`, JSON.stringify(snap.blueprint, null, 2), "application/json");
    }
    if (q.kind === "context") {
      const valid = new Set<string>(CONTEXT_SECTIONS.map((s) => s.id));
      const requested = (q.sections ?? "").split(",").filter((s) => valid.has(s)) as ContextSectionId[];
      const sections = requested.length ? requested : CONTEXT_SECTIONS.map((s) => s.id);
      const out = renderContext(await buildContextInput(tx, app, snap, sections), q.format);
      await record("context", q.format, snap.id, sections);
      return attachment(out.filename, out.content, out.mime);
    }
    const input = await buildRecoveryInput(tx, app, snap);
    await record("recovery", q.format, snap.id);
    const name = `${slug(app.name)}-recovery`;
    if (q.format === "json") return attachment(`${name}.json`, JSON.stringify(buildRecoveryData(input), null, 2), "application/json");
    if (q.format === "html") return attachment(`${name}.html`, renderRecoveryHtml(input), "text/html");
    return attachment(`${name}.md`, renderRecoveryMarkdown(input), "text/markdown");
  });
  return result ?? Response.json({ error: "Not found." }, { status: 404 });
}
