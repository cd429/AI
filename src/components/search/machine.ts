"use client";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { api, idemKey } from "../api";

export interface Eligibility { sourceId: string; name: string; tier: string; eligible: boolean; plannedStatus: string; reason: string; scope: string; rights: string; lastSuccessAt: string | null }
export interface Plan {
  originalText: string; intent: string; terms: string[]; phrases: string[]; anyOf: string[]; exclude: string[]; sourceIds: string[]; sourceTypes: string[]; excludeUnverified: boolean;
  since: string | null; until: string | null; timeLabel: string | null; timezone: string; frozenNow: string; region: { label: string; match: string; bbox: number[] | null } | null; bbox: number[] | null; notes: string[]; clarification: string | null; maxResults: number; [k: string]: unknown;
}
export interface Run {
  id: string; status: string; snapshot_at: string; created_at: string; finished_at: string | null; hit_count: number; plan: Plan;
  counts: { hits: number; groups: number; located: number; unlocated: number; region_only: number; events: number; official: number; retracted: number };
  coverage: { source_id: string; name: string; tier: string; status: string; returned: number; accepted: number; excluded: number; reason: string | null; scope_note: string | null; checked_at: string | null; rights: string }[];
  statement: string;
}
export interface Hit {
  rank: number; score: number; why: string[] | string | null; group_key: string; id: string; source_id: string; title: string; excerpt: string | null; publisher: string; source_type: string; category: string; canonical_url: string | null;
  published_at: string | null; occurred_start: string | null; occurred_precision: string; location_type: string; location_label: string | null; evidence_state: string; record_status: string; syndication_group: string | null; synthetic: boolean;
  events: { eventId: string; role: string }[] | null;
}

/** Vision/Search state machine: Idle → Planning → Running → Partial|Complete|Cancelled|Failed; Review is a view over Complete. */
export type Phase = "idle" | "planning" | "planned" | "running" | "partial" | "complete" | "cancelled" | "failed" | "empty" | "refused";
interface S { phase: Phase; text: string; plan: Plan | null; sources: Eligibility[]; run: Run | null; hits: Hit[]; error: string | null; req: number }
type A =
  | { t: "plan"; text: string; req: number }
  | { t: "planned"; plan: Plan; sources: Eligibility[]; req: number }
  | { t: "run"; req: number }
  | { t: "progress"; run: Run; hits: Hit[]; req: number }
  | { t: "cancelled"; req: number }
  | { t: "fail"; error: string; req: number }
  | { t: "reset" };

function reducer(s: S, a: A): S {
  if ("req" in a && a.req !== s.req && a.t !== "plan" && a.t !== "run") return s; // stale async result
  switch (a.t) {
    case "plan":
      return { ...s, phase: "planning", text: a.text, req: a.req, error: null, run: null, hits: [] };
    case "planned":
      return { ...s, phase: a.plan.intent === "restricted" ? "refused" : "planned", plan: a.plan, sources: a.sources };
    case "run":
      return { ...s, phase: "running", req: a.req, error: null };
    case "progress": {
      const st = a.run.status;
      const phase: Phase = st === "complete" ? (a.run.counts.hits ? "complete" : "empty") : st === "partial" ? "partial" : st === "cancelled" ? "cancelled" : st === "failed" ? "failed" : "running";
      return { ...s, run: a.run, hits: a.hits, phase };
    }
    case "cancelled":
      return { ...s, phase: "cancelled" };
    case "fail":
      return { ...s, phase: "failed", error: a.error };
    case "reset":
      return { phase: "idle", text: "", plan: null, sources: [], run: null, hits: [], error: null, req: s.req + 1 };
  }
}

export function useSearchMachine() {
  const [s, d] = useReducer(reducer, { phase: "idle", text: "", plan: null, sources: [], run: null, hits: [], error: null, req: 0 });
  const reqRef = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const plan = useCallback(async (text: string, opts: { bbox?: number[] | null; excludeUnverified?: boolean; mode?: string; sort?: string; since?: string | null } = {}) => {
    const req = ++reqRef.current;
    d({ t: "plan", text, req });
    try {
      const r = await api<{ plan: Plan; sources: Eligibility[] }>("/api/search/plan", { body: { text, ...opts } });
      d({ t: "planned", plan: r.plan, sources: r.sources, req });
      return r.plan;
    } catch (e) {
      d({ t: "fail", error: (e as Error).message, req });
      return null;
    }
  }, []);

  const pollRef = useRef<(id: string, req: number, sort: string, attempt?: number) => Promise<void>>(async () => {});
  const poll = useCallback(async (id: string, req: number, sort: string, attempt = 0) => {
    try {
      const [run, res] = await Promise.all([api<Run>(`/api/search/runs/${id}`), api<{ items: Hit[] }>(`/api/search/runs/${id}/results?limit=100&sort=${sort}`)]);
      if (req !== reqRef.current) return;
      d({ t: "progress", run, hits: res.items, req });
      if ((run.status === "running" || run.status === "queued") && attempt < 40) timer.current = setTimeout(() => void pollRef.current(id, req, sort, attempt + 1), Math.min(1500 + attempt * 250, 5000));
    } catch (e) {
      if (req === reqRef.current) d({ t: "fail", error: (e as Error).message, req });
    }
  }, []);
  useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  const run = useCallback(async (p: Plan, sort = "relevance") => {
    const req = ++reqRef.current;
    d({ t: "run", req });
    try {
      const r = await api<Run>("/api/search/runs", { body: { plan: p, idempotencyKey: idemKey("run") } });
      try { sessionStorage.setItem("meridian.lastRun", r.id); } catch {}
      await poll(r.id, req, sort);
      return r.id;
    } catch (e) {
      d({ t: "fail", error: (e as Error).message, req });
      return null;
    }
  }, [poll]);

  const open = useCallback(async (id: string, sort = "relevance") => {
    const req = ++reqRef.current;
    d({ t: "run", req });
    await poll(id, req, sort);
  }, [poll]);

  const cancel = useCallback(async () => {
    const id = s.run?.id;
    const req = reqRef.current;
    if (timer.current) clearTimeout(timer.current);
    if (id) await api(`/api/search/runs/${id}`, { method: "DELETE" }).catch(() => {});
    d({ t: "cancelled", req });
  }, [s.run?.id]);

  const reset = useCallback(() => {
    reqRef.current++;
    if (timer.current) clearTimeout(timer.current);
    d({ t: "reset" });
  }, []);

  return { s, plan, run, open, cancel, reset };
}

export function whyText(w: Hit["why"]): string {
  if (!w) return "";
  return Array.isArray(w) ? w.join(" · ") : String(w);
}
