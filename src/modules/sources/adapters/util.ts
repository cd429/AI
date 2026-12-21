/* eslint-disable @typescript-eslint/no-explicit-any -- raw third-party JSON is untyped here; every candidate is validated by the zod Candidate schema in collect() before use. */
import { Candidate } from "@/lib/types";
import type { NormalizeResult } from "../types";

export function toIso(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  const t = d.getTime();
  if (!Number.isFinite(t)) return null;
  // Reject absurd timestamps (before 1900 or > 2 years in future): treat as unparseable.
  if (t < -2208988800000 || t > Date.now() + 2 * 365 * 864e5) return null;
  return d.toISOString();
}

/** Strip markup to plain text. Feed HTML is never rendered. */
export function stripHtml(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&#8217;/g, "'")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function clip(s: string | null | undefined, n: number): string | null {
  if (!s) return null;
  const t = s.trim();
  if (!t) return null;
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

export function validLonLat(lon: unknown, lat: unknown): [number, number] | null {
  const x = Number(lon);
  const y = Number(lat);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < -180 || x > 180 || y < -90 || y > 90) return null;
  return [x, y];
}

export function safeUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const url = new URL(u.trim().replace(/&amp;/gi, "&"));
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // Links are only ever shown over https; upgrade feeds that still publish http:// links.
    if (url.protocol === "http:") url.protocol = "https:";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Validate each raw candidate; invalid ones go to quarantine rather than being "fixed". */
export function collect(raw: unknown[], build: (r: any) => unknown): NormalizeResult {
  const candidates: Candidate[] = [];
  const quarantined: { reason: string; sample: string }[] = [];
  let newest: string | null = null;
  for (const r of raw) {
    let built: unknown;
    try {
      built = build(r);
    } catch (e) {
      quarantined.push({ reason: `normalize error: ${(e as Error).message.slice(0, 120)}`, sample: JSON.stringify(r).slice(0, 300) });
      continue;
    }
    if (built === null) continue; // deliberately skipped (e.g. test message)
    const parsed = Candidate.safeParse(built);
    if (!parsed.success) {
      quarantined.push({ reason: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 200), sample: JSON.stringify(r).slice(0, 300) });
      continue;
    }
    candidates.push(parsed.data);
    const t = parsed.data.sourceUpdatedAt ?? parsed.data.publishedAt;
    if (t && (!newest || t > newest)) newest = t;
  }
  return { candidates, quarantined, newestUpstreamAt: newest };
}

export function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("malformed JSON from upstream");
  }
}
