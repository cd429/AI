import { z } from "zod";

/**
 * Deterministic query parser → SearchPlan. No model required.
 * Supports: "quoted phrases", -exclusions, OR, AND (implicit), source:<id>, type:official|publisher|community,
 * after:YYYY-MM-DD, before:YYYY-MM-DD, relative windows (today, yesterday, last N hours/days/weeks, this week,
 * past 24 hours), "official only", "not unverified", region phrases ("in Harbor County", "near Japan").
 */

export const SearchMode = z.enum(["all", "news", "official", "community", "documents", "reference", "geographic", "archived"]);
export const Sort = z.enum(["relevance", "newest", "oldest", "official"]);

export const SearchPlan = z.object({
  version: z.literal(1),
  originalText: z.string().max(500),
  intent: z.enum(["event-search", "general-knowledge", "help", "restricted", "too-broad", "empty"]),
  terms: z.array(z.string().max(80)).max(24),
  phrases: z.array(z.string().max(120)).max(8),
  anyOf: z.array(z.string().max(80)).max(12),
  exclude: z.array(z.string().max(80)).max(12),
  sourceIds: z.array(z.string().max(60)).max(30),
  sourceTypes: z.array(z.enum(["official", "publisher", "community", "reference", "authorized-document", "analyst-note"])).max(6),
  excludeUnverified: z.boolean(),
  mode: SearchMode,
  sort: Sort,
  since: z.string().datetime().nullable(),
  until: z.string().datetime().nullable(),
  timeBasis: z.enum(["occurred-or-published", "published", "occurred"]),
  timeLabel: z.string().max(120).nullable(),
  timezone: z.string().max(60),
  frozenNow: z.string().datetime(),
  region: z.object({ label: z.string().max(120), bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(), match: z.enum(["exact", "ambiguous", "unresolved"]) }).nullable(),
  bbox: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]).nullable(),
  maxResults: z.number().int().min(1).max(1000),
  notes: z.array(z.string().max(300)).max(10),
  clarification: z.string().max(300).nullable(),
});
export type SearchPlan = z.infer<typeof SearchPlan>;

export interface PlaceIndexEntry {
  label: string;
  aliases: string[];
  bbox: [number, number, number, number];
}

const STOP = new Set(
  "a an the and or of in on at to for from by with about what whats what's which who whom is are was were be been being do does did has have had it its this that these those there their them they i me my we our you your show find get give tell list latest recent current please any all near around within over into than then so as if happened happening changed change changes report reports news update updates".split(" "),
);

const RESTRICTED = [
  /\b(home|residential)\s+address(es)?\b/i,
  /\bwhere\s+(does|do|did)\s+\w+(\s+\w+)?\s+live\b/i,
  /\bsocial\s+(media\s+)?accounts?\b/i,
  /\b(daily\s+)?movements?\s+of\b|\bdaily\s+movements\b/i,
  /\b(track|trace|follow|locate|stalk)\s+(a\s+|this\s+|that\s+)?(person|someone|him|her|them|individual|suspect|phone|device|vehicle|car|plate)\b/i,
  /\bwho\s+is\s+(in|this)\s+(this\s+)?(photo|picture|image)\b/i,
  /\b(face|facial)\s+(match|recognition|search)\b/i,
  /\bidentify\s+(the\s+)?(person|people|man|woman|individual)\b/i,
  /\b(license|licence)\s+plate\b/i,
  /\bpatrol\s+(routes?|positions?)\b/i,
  /\bdox+(ing)?\b/i,
  /\bfind\s+everyone\s+(nearby|near)\b/i,
  /\b(track|trace|follow|locate|find|stalk|monitor)\b.{0,40}\b(location|whereabouts|address|phone\s+number|where\s+\w+\s+(is|are|lives?|stays?))\b/i,
  /\b(my\s+)?(ex|girlfriend|boyfriend|wife|husband|partner|neighbou?r|co-?worker|boss)('s)?\s+(location|whereabouts|address|phone|accounts?)\b/i,
];
const TOO_BROAD = [/\beverything\b.*\b(every|all)\s+(site|source|website)s?\b/i, /^\s*(everything|all|anything)\s*$/i, /\bsearch\s+the\s+(whole|entire)\s+internet\b/i];
const GENERAL = [/^\s*(explain|define|what\s+is|what\s+are|how\s+(is|are|does|do)\s+\w+\s+(measured|work|calculated|defined))\b/i];
const HELP = [/^\s*how\s+do\s+i\b/i, /\b(keyboard\s+shortcuts?|where\s+is\s+the|open\s+(the\s+)?(timeline|graph|settings|sources|notebooks?|reports?|help))\b/i];

function tzOffsetMinutes(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Midnight of the local calendar day containing `at`, in tz, as a UTC Date (DST-safe). */
export function startOfLocalDay(at: Date, tz: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  const [y, m, d] = parts.split("-").map(Number) as [number, number, number];
  // initial guess using offset at `at`, then correct with the offset at the guessed instant
  let guess = new Date(Date.UTC(y, m - 1, d) - tzOffsetMinutes(tz, at) * 60000);
  guess = new Date(Date.UTC(y, m - 1, d) - tzOffsetMinutes(tz, guess) * 60000);
  return guess;
}

function localDate(dateStr: string, tz: string, endOfDay = false): Date | null {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, mo - 1, d, 12));
  if (probe.getUTCMonth() !== mo - 1) return null; // e.g. 2026-02-31
  const start = startOfLocalDay(probe, tz);
  return endOfDay ? new Date(startOfLocalDay(new Date(start.getTime() + 36 * 3600_000), tz).getTime()) : start;
}

export function parseQuery(
  input: string,
  opts: { now: Date; timezone: string; places: PlaceIndexEntry[]; mode?: z.infer<typeof SearchMode>; sort?: z.infer<typeof Sort>; maxResults?: number; bbox?: [number, number, number, number] | null },
): SearchPlan {
  const original = input.slice(0, 500);
  let text = ` ${original} `;
  const notes: string[] = [];
  const phrases: string[] = [];
  const exclude: string[] = [];
  const anyOf: string[] = [];
  const sourceIds: string[] = [];
  const sourceTypes: SearchPlan["sourceTypes"] = [];
  let since: Date | null = null;
  let until: Date | null = null;
  let timeLabel: string | null = null;
  let excludeUnverified = false;
  let clarification: string | null = null;

  const intent: SearchPlan["intent"] = !original.trim()
    ? "empty"
    : RESTRICTED.some((r) => r.test(original))
      ? "restricted"
      : TOO_BROAD.some((r) => r.test(original))
        ? "too-broad"
        : HELP.some((r) => r.test(original))
          ? "help"
          : GENERAL.some((r) => r.test(original))
            ? "general-knowledge"
            : "event-search";

  text = text.replace(/"([^"]{1,120})"/g, (_, p: string) => {
    phrases.push(p.trim().toLowerCase());
    return " ";
  });
  text = text.replace(/\s-(\w[\w-]{0,40})/g, (_, w: string) => {
    exclude.push(w.toLowerCase());
    return " ";
  });
  text = text.replace(/\bsource:([a-z0-9-]{1,60})/gi, (_, s: string) => {
    sourceIds.push(s.toLowerCase());
    return " ";
  });
  text = text.replace(/\btype:(official|publisher|community)\b/gi, (_, t: string) => {
    sourceTypes.push(t.toLowerCase() as "official");
    return " ";
  });
  text = text.replace(/\bafter:(\S+)/gi, (_, d: string) => {
    const v = localDate(d, opts.timezone);
    if (v) since = v;
    else notes.push(`Ignored invalid date "after:${d.slice(0, 20)}" (use YYYY-MM-DD).`);
    return " ";
  });
  text = text.replace(/\bbefore:(\S+)/gi, (_, d: string) => {
    const v = localDate(d, opts.timezone);
    if (v) until = v;
    else notes.push(`Ignored invalid date "before:${d.slice(0, 20)}" (use YYYY-MM-DD).`);
    return " ";
  });
  if (/\bofficial(\s+sources?)?\s+only\b|\bonly\s+official\b/i.test(text)) {
    sourceTypes.push("official");
    text = text.replace(/\bofficial(\s+sources?)?\s+only\b|\bonly\s+official\b/gi, " ");
  }
  if (/\bnot\s+unverified(\s+leads)?\b|\bno\s+unverified\b|\bsource-linked\b/i.test(text)) {
    excludeUnverified = true;
    text = text.replace(/\bnot\s+unverified(\s+leads)?\b|\bno\s+unverified\b|\bsource-linked\b/gi, " ");
  }

  const now = opts.now;
  const rel = text.match(/\b(?:last|past|within\s+the\s+last|in\s+the\s+last)\s+(\d{1,3})\s*(hours?|hrs?|h|days?|d|weeks?|w)\b/i);
  if (rel) {
    const n = Math.min(Number(rel[1]), 365);
    const unit = rel[2]!.toLowerCase();
    const ms = unit.startsWith("h") ? 3600_000 : unit.startsWith("w") ? 7 * 864e5 : 864e5;
    since = new Date(now.getTime() - n * ms);
    until = now;
    timeLabel = `last ${n} ${unit.startsWith("h") ? "hours" : unit.startsWith("w") ? "weeks" : "days"}`;
    text = text.replace(rel[0], " ");
  } else if (/\b(?:last|past)\s+(24\s*hours|day)\b/i.test(text)) {
    since = new Date(now.getTime() - 864e5);
    until = now;
    timeLabel = "last 24 hours";
  } else if (/\btoday\b/i.test(text)) {
    since = startOfLocalDay(now, opts.timezone);
    until = now;
    timeLabel = `today (${opts.timezone})`;
    text = text.replace(/\btoday\b/gi, " ");
  } else if (/\byesterday\b/i.test(text)) {
    until = startOfLocalDay(now, opts.timezone);
    since = startOfLocalDay(new Date(until.getTime() - 12 * 3600_000), opts.timezone);
    timeLabel = `yesterday (${opts.timezone})`;
    text = text.replace(/\byesterday\b/gi, " ");
  } else if (/\bthis\s+week\b/i.test(text)) {
    since = new Date(now.getTime() - 7 * 864e5);
    until = now;
    timeLabel = "past 7 days";
    text = text.replace(/\bthis\s+week\b/gi, " ");
  } else if (/\bover\s+the\s+weekend\b|\bthis\s+weekend\b/i.test(text)) {
    since = new Date(now.getTime() - 3 * 864e5);
    until = now;
    timeLabel = "past 3 days (weekend, approximate)";
    notes.push("“Weekend” interpreted as the past 3 days; adjust the date range if you meant a specific weekend.");
  }
  if (since && until && since > until) {
    notes.push("Start date is after end date; the range was swapped.");
    [since, until] = [until, since];
  }

  // Region: longest alias match wins; ambiguous when multiple different places share the alias.
  let region: SearchPlan["region"] = null;
  const lower = text.toLowerCase();
  let best: { e: PlaceIndexEntry; alias: string; count: number } | null = null;
  for (const e of opts.places) {
    for (const a of e.aliases) {
      if (a.length < 3) continue;
      const re = new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(lower) && (!best || a.length > best.alias.length)) {
        const count = opts.places.filter((p) => p.aliases.includes(a)).length;
        best = { e, alias: a, count };
      }
    }
  }
  if (best) {
    region = { label: best.e.label, bbox: best.e.bbox, match: best.count > 1 ? "ambiguous" : "exact" };
    if (best.count > 1) notes.push(`“${best.alias}” matches ${best.count} places; using ${best.e.label}. Choose another in the scope selector if needed.`);
    const aliasRe = new RegExp(`\\b(?:in|near|around|at|for)?\\s*${best.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    text = text.replace(aliasRe, " ");
  }

  // OR groups: "flood OR storm"
  const orMatch = text.match(/(\w+)\s+OR\s+(\w+)/);
  if (orMatch) {
    anyOf.push(orMatch[1]!.toLowerCase(), orMatch[2]!.toLowerCase());
    text = text.replace(orMatch[0], " ");
  }

  const terms = Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
        .split(/\s+/)
        .map((t) => t.replace(/^['-]+|['-]+$/g, ""))
        .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d{1,2}$/.test(t) && !["hours", "hour", "days", "day", "weeks", "week", "and", "not"].includes(t)),
    ),
  ).slice(0, 24);

  if (intent === "too-broad") clarification = "That would be an unbounded collection. Which topic, place or time window should I search? For example: “flood advisories in Harbor County in the last 24 hours”.";
  if (intent === "event-search" && terms.length === 0 && phrases.length === 0 && !region && !since && sourceTypes.length === 0)
    clarification = "Add a topic, place or time window so the search stays bounded.";

  return SearchPlan.parse({
    version: 1,
    originalText: original,
    intent,
    terms,
    phrases,
    anyOf,
    exclude,
    sourceIds: Array.from(new Set(sourceIds)),
    sourceTypes: Array.from(new Set(sourceTypes)),
    excludeUnverified,
    mode: opts.mode ?? (sourceTypes.includes("official") ? "official" : "all"),
    sort: opts.sort ?? "relevance",
    since: since ? (since as Date).toISOString() : null,
    until: until ? (until as Date).toISOString() : null,
    timeBasis: "occurred-or-published",
    timeLabel,
    timezone: opts.timezone,
    frozenNow: now.toISOString(),
    region,
    bbox: opts.bbox ?? null,
    maxResults: opts.maxResults ?? 200,
    notes,
    clarification,
  });
}
