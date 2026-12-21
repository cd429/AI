import { z } from "zod";
import { q, q1 } from "@/lib/db";
import { newId } from "@/lib/ids";
import { env } from "@/lib/env";
import type { RequestContext } from "@/lib/context";
import { audit } from "@/lib/audit";
import { createRun, getRun, makePlan } from "@/modules/search/engine";
import type { SearchPlan } from "@/modules/search/parse";
import { localModelGenerate } from "./local-model";
import { hostedModelGenerate } from "./hosted-model";

export const ACTIONS = [
  "search_public_topic", "search_local_index", "set_time_range", "set_source_filter", "set_region_scope", "show_public_event",
  "summarize_evidence", "compare_sources", "show_timeline", "show_graph", "show_coverage", "open_source_link", "create_report_draft",
  "select_notebook_items", "save_view", "preview_watch_rule", "open_external_search",
] as const;

export const ActionSuggestion = z.object({
  action: z.enum(ACTIONS),
  label: z.string().max(80),
  params: z.record(z.string(), z.union([z.string().max(300), z.number(), z.boolean(), z.array(z.string().max(80)).max(20)])).default({}),
  classification: z.enum(["read-only", "local-reversible", "private-save", "external"]),
});

export const Citation = z.object({ recordId: z.string(), version: z.number().int().positive() });

export const Answer = z.object({
  version: z.literal(1),
  requestId: z.string(),
  snapshotId: z.string().nullable(),
  mode: z.enum(["demo", "public-research", "authorized-notebook"]),
  provider: z.object({ kind: z.enum(["deterministic", "local", "approved-cloud"]), model: z.string().optional() }),
  intent: z.string(),
  shortAnswer: z.string().max(1200),
  sections: z.array(
    z.object({
      heading: z.enum(["What is known", "Unconfirmed", "Corrected or withdrawn", "Gaps", "Background"]),
      claims: z.array(
        z.object({
          id: z.string(),
          statement: z.string().max(600),
          kind: z.enum(["reported", "corroborated", "summary", "inference", "unknown"]),
          evidence: z.array(Citation).max(12),
          conflicts: z.array(Citation).max(12),
          review: z.enum(["supported", "needs-review", "insufficient"]),
        }),
      ),
    }),
  ),
  limitations: z.array(z.string().max(400)).max(12),
  coverage: z.object({ searched: z.number(), notSearched: z.number(), failed: z.number(), statement: z.string() }).nullable(),
  suggestions: z.array(ActionSuggestion).max(8),
  assembly: z.array(z.string().max(300)).max(12),
  generatedAt: z.string(),
  scenarioTime: z.string().nullable(),
  synthetic: z.boolean(),
});
export type Answer = z.infer<typeof Answer>;

export const AnswerRequest = z.object({
  question: z.string().min(1).max(500),
  runId: z.string().max(40).optional(),
  eventIds: z.array(z.string().max(40)).max(20).optional(),
  notebookId: z.string().max(40).optional(),
  provider: z.enum(["deterministic", "local", "anthropic"]).optional(),
});

const HELP_TOPICS: { re: RegExp; text: string; href: string }[] = [
  { re: /timeline/i, text: "Open Timeline from the Tools menu, or press G then T. It shows occurrence vs publication time for the current scope.", href: "/timeline" },
  { re: /graph|relationship/i, text: "Open Graph from the Tools menu (G then G). Every edge shows the evidence record behind it.", href: "/graph" },
  { re: /notebook/i, text: "Notebooks hold your own selected references, notes and uploads. Open Notebooks in the left rail (G then N).", href: "/notebooks" },
  { re: /report|export|brief/i, text: "Reports are created from a search snapshot or notebook, then reviewed and exported as Markdown, PDF, JSON or CSV.", href: "/reports" },
  { re: /source|feed/i, text: "The Sources page lists every connector with real health, rights and configuration state.", href: "/sources" },
  { re: /shortcut|keyboard/i, text: "Press ? or open Help for the full keyboard shortcut list. Ctrl/Cmd+K opens the command palette.", href: "/help" },
  { re: /setting|model|theme|privacy/i, text: "Settings covers theme, motion, timezone, local model, collection pause, backup and demo reset.", href: "/settings" },
];

type ClaimRow = { id: string; event_id: string; statement: string; kind: Answer["sections"][number]["claims"][number]["kind"]; supports: string[]; conflicts: string[]; review: "supported" | "needs-review" | "insufficient"; status: string };

async function citations(ids: string[], workspaceId: string) {
  if (!ids.length) return new Map<string, number>();
  const rows = await q<{ id: string; current_version: number }>(`SELECT id, current_version FROM source_records WHERE workspace_id = $1 AND id = ANY($2)`, [workspaceId, ids]);
  return new Map(rows.map((r) => [r.id, r.current_version]));
}

function restrictedAnswer(ctx: RequestContext, requestId: string): Answer {
  return {
    version: 1,
    requestId,
    snapshotId: null,
    mode: ctx.mode,
    provider: { kind: "deterministic" },
    intent: "restricted",
    shortAnswer:
      "I can't help find, track or identify a private person — that includes social accounts, home addresses, daily movements and matching faces in photos. No search or identity lookup was run. I can search official notices and public reporting about an event or place, or help you organize material you're authorized to use in a notebook.",
    sections: [],
    limitations: ["This boundary is enforced in the search planner and source adapters, not only in this message."],
    coverage: null,
    suggestions: [
      { action: "search_public_topic", label: "Search public notices for an event or place", params: {}, classification: "read-only" },
      { action: "select_notebook_items", label: "Open a notebook for authorized material", params: {}, classification: "private-save" },
    ],
    assembly: ["Request classified as restricted by deterministic policy rules before any retrieval."],
    generatedAt: new Date().toISOString(),
    scenarioTime: null,
    synthetic: ctx.synthetic,
  };
}

export async function answer(ctx: RequestContext, req: z.infer<typeof AnswerRequest>): Promise<Answer> {
  const requestId = newId("ans");
  const plan: SearchPlan = await makePlan(ctx, req.question);
  if (plan.intent === "restricted") {
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "assistant.restricted", result: "declined", mode: ctx.mode });
    return restrictedAnswer(ctx, requestId);
  }
  const base = {
    version: 1 as const,
    requestId,
    mode: ctx.mode,
    provider: { kind: "deterministic" as const },
    generatedAt: new Date().toISOString(),
    scenarioTime: ctx.mode === "demo" ? plan.frozenNow : null,
    synthetic: ctx.synthetic,
  };
  if (plan.intent === "help") {
    const topic = HELP_TOPICS.find((t) => t.re.test(req.question));
    return Answer.parse({
      ...base,
      snapshotId: null,
      intent: "help",
      shortAnswer: topic?.text ?? "Open Help for keyboard shortcuts, evidence meanings and troubleshooting.",
      sections: [],
      limitations: [],
      coverage: null,
      suggestions: [{ action: "open_source_link", label: "Open it", params: { href: topic?.href ?? "/help" }, classification: "read-only" }],
      assembly: ["Answered from built-in product documentation (no search run)."],
    });
  }
  if (plan.intent === "too-broad" || plan.intent === "empty") {
    return Answer.parse({
      ...base,
      snapshotId: null,
      intent: "clarify",
      shortAnswer: plan.clarification ?? "What topic, place or time window should I look at?",
      sections: [],
      limitations: ["NEXAVRYN searches the local index and the sources you've enabled — never “every site”. See the Sources page for exact coverage."],
      coverage: null,
      suggestions: [{ action: "show_coverage", label: "See which sources are enabled", params: {}, classification: "read-only" }],
      assembly: ["Scope too broad to run a bounded search; asked one clarifying question."],
    });
  }

  // Resolve context: explicit event selection > given run > fresh run from the question.
  const wantsConfirmUnknown = /\b(confirm|confirmed|known|unknown|missing|verified|unverified|gaps?)\b/i.test(req.question);
  let runId = req.runId ?? null;
  let eventIds = req.eventIds ?? [];
  if (runId) {
    const ok = await q1(`SELECT 1 FROM search_runs WHERE id = $1 AND workspace_id = $2`, [runId, ctx.workspaceId]);
    if (!ok) runId = null;
  }
  if (eventIds.length) {
    const ok = await q<{ id: string }>(`SELECT id FROM events WHERE workspace_id = $1 AND id = ANY($2)`, [ctx.workspaceId, eventIds]);
    eventIds = ok.map((r) => r.id); // drop ids from other workspaces silently (never leak existence)
  }
  if (!runId && !eventIds.length) {
    const followUpOnly = wantsConfirmUnknown && plan.terms.filter((t) => !["confirmed", "known", "unknown", "still", "missing", "evidence"].includes(t)).length === 0;
    const effective = followUpOnly ? await makePlan(ctx, ctx.mode === "demo" ? "Harbor County last 24 hours" : "last 24 hours") : plan;
    if (effective.clarification && !followUpOnly) {
      return Answer.parse({ ...base, snapshotId: null, intent: "clarify", shortAnswer: effective.clarification, sections: [], limitations: [], coverage: null, suggestions: [], assembly: ["Asked one clarifying question."] });
    }
    runId = await createRun(ctx, effective);
  }
  const run = runId ? await getRun(ctx, runId) : null;
  if (runId && !eventIds.length) {
    const evs = await q<{ event_id: string }>(
      `SELECT ee.event_id, min(h.rank) AS r FROM search_hits h JOIN event_evidence ee ON ee.record_id = h.record_id WHERE h.run_id = $1 GROUP BY ee.event_id ORDER BY r LIMIT 10`,
      [runId],
    );
    eventIds = evs.map((e) => e.event_id);
  }
  const claims = eventIds.length ? await q<ClaimRow>(`SELECT id, event_id, statement, kind, supports, conflicts, review, status FROM claims WHERE event_id = ANY($1) ORDER BY created_at, id`, [eventIds]) : [];
  const events = eventIds.length
    ? await q<{ id: string; title: string; state: string; occurred_precision: string; location_type: string }>(`SELECT id, title, state, occurred_precision, location_type FROM events WHERE id = ANY($1) AND workspace_id = $2`, [eventIds, ctx.workspaceId])
    : [];
  // Events without curated claims (live data): derive one "reported" claim per event from its supporting records.
  const derived: ClaimRow[] = [];
  for (const e of events) {
    if (claims.some((c) => c.event_id === e.id)) continue;
    const recs = await q<{ id: string; title: string; source_type: string }>(
      `SELECT r.id, r.title, r.source_type FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = $1 AND ee.role IN ('supports','corrects') AND r.record_status = 'current' ORDER BY r.published_at DESC LIMIT 4`,
      [e.id],
    );
    if (!recs.length) continue;
    derived.push({ id: `derived:${e.id}`, event_id: e.id, statement: `${recs[0]!.source_type === "official" ? "Official source reports" : "Source reports"}: ${recs[0]!.title}`, kind: recs.length > 1 && e.state === "corroborated" ? "corroborated" : "reported", supports: recs.map((r) => r.id), conflicts: [], review: "supported", status: "current" });
  }
  const all = [...claims, ...derived];
  const allIds = Array.from(new Set(all.flatMap((c) => [...c.supports, ...c.conflicts])));
  const versions = await citations(allIds, ctx.workspaceId);
  const cite = (ids: string[]) => ids.filter((i) => versions.has(i)).map((i) => ({ recordId: i, version: versions.get(i)! }));
  const toClaim = (c: ClaimRow) => ({ id: c.id, statement: c.statement, kind: c.kind, evidence: cite(c.supports), conflicts: cite(c.conflicts), review: c.review });
  const retractedIds = new Set((await q<{ id: string }>(`SELECT id FROM source_records WHERE workspace_id = $1 AND id = ANY($2) AND record_status = 'retracted'`, [ctx.workspaceId, allIds])).map((r) => r.id));

  const known = all.filter((c) => c.status === "current" && c.review === "supported" && c.conflicts.length === 0);
  const unconfirmed = all.filter((c) => c.status === "current" && (c.review === "needs-review" || (c.review === "supported" && c.conflicts.length > 0)));
  const corrected = all.filter((c) => c.status === "superseded" || c.supports.some((s) => retractedIds.has(s)));
  const gaps = all.filter((c) => c.status === "current" && c.review === "insufficient" && !c.supports.some((s) => retractedIds.has(s)));

  const coverage = run
    ? {
        searched: run.coverage.filter((o) => ["complete", "cached", "stale", "querying"].includes(o.status)).length,
        notSearched: run.coverage.filter((o) => !["complete", "cached", "stale", "querying", "error", "timeout", "rate-limited", "unavailable"].includes(o.status)).length,
        failed: run.coverage.filter((o) => ["error", "timeout", "rate-limited", "unavailable"].includes(o.status)).length,
        statement: run.statement,
      }
    : null;
  const limitations: string[] = [];
  if (ctx.synthetic) limitations.push("Training data: every record here is fictional.");
  if (plan.timeLabel) limitations.push(`Time window: ${plan.timeLabel}, resolved against ${ctx.mode === "demo" ? "the frozen scenario clock" : "the current time"} (${plan.timezone}).`);
  if (coverage?.failed) limitations.push(`${coverage.failed} source(s) failed or were unavailable; results may be incomplete.`);
  limitations.push("Social platforms and unconfigured connectors were not searched (see coverage).");
  if (plan.intent === "general-knowledge") limitations.push("General-knowledge questions need a local model for open-ended explanation; showing matching sources only.");
  if (!all.length && run) limitations.push("No matching records is not proof that nothing happened outside the listed coverage.");

  const hitCount = run?.counts?.hits ?? 0;
  const officialKnown = known.filter((c) => c.kind === "corroborated" || c.kind === "reported");
  let short: string;
  if (plan.intent === "general-knowledge") {
    short = `I can find sources, but open-ended explanation needs a local model (not enabled). I found ${hitCount} matching record(s) in the searched sources.`;
  } else if (!events.length && !hitCount) {
    short = `No matching records in the searched sources for this scope. That doesn't establish that nothing happened — ${coverage?.notSearched ?? 0} source(s) were not searched.`;
  } else if (!events.length) {
    short = `${hitCount} matching record(s) found, but none are grouped into an event yet, so there are no assessed claims. Open the results to review the records directly.`;
  } else {
    const lead = officialKnown[0];
    short = `${lead ? `${lead.statement}` : `${events.length} event(s) match.`} ${known.length} finding(s) are supported, ${unconfirmed.length} remain unconfirmed or disputed, ${corrected.length} were corrected or withdrawn, and ${gaps.length} lack sufficient evidence.`;
    if (ctx.synthetic) short = `Training data (fictional). ${short}`;
  }

  const sections: Answer["sections"] = [];
  if (known.length) sections.push({ heading: "What is known", claims: known.map(toClaim) });
  if (unconfirmed.length) sections.push({ heading: "Unconfirmed", claims: unconfirmed.map(toClaim) });
  if (corrected.length) sections.push({ heading: "Corrected or withdrawn", claims: corrected.map(toClaim) });
  if (gaps.length || (wantsConfirmUnknown && coverage?.notSearched)) {
    sections.push({
      heading: "Gaps",
      claims: [
        ...gaps.map(toClaim),
        ...(coverage?.failed ? [{ id: "gap:failed", statement: `${coverage.failed} source(s) could not be reached during this search.`, kind: "unknown" as const, evidence: [], conflicts: [], review: "insufficient" as const }] : []),
      ],
    });
  }

  let provider: Answer["provider"] = { kind: "deterministic" };
  const assembly = [
    `Planner: deterministic parser; intent “${plan.intent}”; ${plan.terms.length} term(s)${plan.region ? `; region ${plan.region.label}` : ""}${plan.timeLabel ? `; ${plan.timeLabel}` : ""}.`,
    run ? `Search snapshot ${run.id}: ${hitCount} hits, ${run.counts?.groups ?? 0} unique stories after syndication grouping.` : "Used the selected events directly.",
    `${events.length} event(s), ${all.length} claim(s); citations verified against ${versions.size} stored record versions in this workspace.`,
    "Claims grouped by stored review state; no model self-confidence used.",
  ];
  let shortAnswer = short;
  const wanted = req.provider ?? env().MODEL_PROVIDER;
  if ((wanted === "local" || wanted === "anthropic") && all.length) {
    const allowed = new Map<string, string>();
    for (const id of allIds) {
      const r = await q1<{ title: string; excerpt: string | null; rights: { modelProcessing?: boolean } }>(`SELECT title, excerpt, rights FROM source_records WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
      if (r?.rights?.modelProcessing) allowed.set(id, `${r.title}\n${r.excerpt ?? ""}`.slice(0, 700));
    }
    const label = wanted === "local" ? "Local model" : "Hosted model";
    const lm = wanted === "local" ? await localModelGenerate(ctx, req.question, allowed, sections) : await hostedModelGenerate(ctx, req.question, allowed, sections);
    if (lm.ok) {
      shortAnswer = lm.text;
      provider = { kind: wanted === "local" ? "local" : "approved-cloud", model: lm.model };
      assembly.push(`${label} ${lm.model} wrote the summary from ${allowed.size} permitted excerpts; ${lm.droppedCitations} unverifiable citation(s) removed; claims and citations remain the deterministic set.`);
    } else {
      assembly.push(`${label} unavailable (${lm.reason}); deterministic summary shown.`);
    }
  }

  const suggestions: Answer["suggestions"] = [];
  if (events[0]) suggestions.push({ action: "show_public_event", label: "Open the main event", params: { eventId: events[0].id }, classification: "read-only" });
  if (runId) suggestions.push({ action: "show_coverage", label: "Show search coverage", params: { runId }, classification: "read-only" });
  suggestions.push({ action: "show_timeline", label: "Open timeline", params: {}, classification: "read-only" });
  if (runId) suggestions.push({ action: "create_report_draft", label: "Create a draft briefing", params: { runId }, classification: "private-save" });
  suggestions.push({ action: "set_source_filter", label: "Show official sources only", params: { sourceTypes: ["official"] }, classification: "local-reversible" });

  const result = Answer.parse({ ...base, provider, snapshotId: runId, intent: plan.intent, shortAnswer, sections, limitations, coverage, suggestions, assembly });
  await q(`INSERT INTO model_runs (id, workspace_id, provider, model, status) VALUES ($1,$2,$3,$4,'ok')`, [requestId, ctx.workspaceId, provider.kind, provider.model ?? null]);
  return result;
}
