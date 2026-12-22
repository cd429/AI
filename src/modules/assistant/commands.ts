import { providerForIdentifier } from "@/modules/sources/identifiers";
/**
 * Terminal command interpreter (deterministic, no AI model). Maps a typed or spoken request to one action from a
 * fixed allowlist. Anything that is not a recognised command becomes a search; the search planner then applies the
 * same public-topic rules (including refusing person lookups) as every other search in the app.
 * Pure and dependency-free so it runs in the browser and in unit tests.
 */

export type SearchMode = "all" | "news" | "official" | "community" | "reference" | "documents";
export type BoardLayout = "radial" | "source" | "chronology";

export type TerminalAction =
  | { kind: "search"; text: string; mode: SearchMode; usedContext: boolean }
  | { kind: "lookup"; ref: string }
  | { kind: "sources" }
  | { kind: "compare" }
  | { kind: "board"; layout?: BoardLayout }
  | { kind: "timeline" }
  | { kind: "map" }
  | { kind: "summarize" }
  | { kind: "unverified" }
  | { kind: "briefing" }
  | { kind: "more" }
  | { kind: "help" }
  | { kind: "clear" }
  | { kind: "needs-results"; wanted: string };

export interface TerminalContext {
  hasResults: boolean;
  /** Title of the record or event the analyst is focused on, used to resolve "this incident". */
  focusTitle?: string | null;
  lastQuery?: string | null;
}

export const ACTION_LABEL: Record<TerminalAction["kind"], string> = {
  search: "Search",
  lookup: "Exact record lookup",
  sources: "Show original sources",
  compare: "Compare records",
  board: "Open investigation board",
  timeline: "Show timeline",
  map: "Show on map",
  summarize: "Summarize evidence",
  unverified: "Show what remains unverified",
  briefing: "Generate briefing",
  more: "Show more results",
  help: "Help",
  clear: "Clear the screen",
  "needs-results": "Needs results first",
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ");
const has = (t: string, re: RegExp) => re.test(t);

/** A record key looks like an identifier: letters/digits joined by dashes or underscores, with at least one digit. */
export function looksLikeKey(s: string): boolean {
  const t = s.trim();
  if (providerForIdentifier(t)) return true;
  return /^[A-Za-z][A-Za-z0-9]*([-_][A-Za-z0-9]+)+$/.test(t) && /\d/.test(t) && t.length <= 60;
}

function modeFor(t: string): SearchMode {
  if (has(t, /\b(social|posts?|hashtag|mastodon|bluesky|community)\b/)) return "community";
  if (has(t, /\b(news|articles?|reporting|headlines?|press)\b/)) return "news";
  if (has(t, /\b(official|government|agency|statements?|notices?|advisor(y|ies))\b/) && !has(t, /\bnews\b/)) return "official";
  if (has(t, /\b(documents?|uploads?|notebooks?|my files)\b/)) return "documents";
  if (has(t, /\b(background|reference|explain|what is|who is the|history of)\b/)) return "reference";
  return "all";
}

const STRIP_SEARCH = /^(please\s+)?(search|find|look\s*up|look\s+for|query|show\s+me|get|pull(\s+up)?|retrieve)\s+(for\s+)?/i;
const CONTEXT_REF = /\b(this|that|the)\s+(incident|event|story|record|report|topic|case|situation)\b|\babout\s+(this|that|it)\b/i;

export function interpret(input: string, ctx: TerminalContext): TerminalAction {
  const raw = norm(input);
  const t = raw.toLowerCase().replace(/[?.!]+$/, "");
  if (!t) return { kind: "help" };
  if (/^(help|\?|commands|what can you do)$/.test(t)) return { kind: "help" };
  if (/^(clear|cls|reset|new investigation)$/.test(t)) return { kind: "clear" };

  const ref = raw.match(/^(ref|key|record|lookup|id)[:\s]+(\S+)$/i);
  if (ref) return { kind: "lookup", ref: ref[2]! };
  if (looksLikeKey(raw)) return { kind: "lookup", ref: raw };
  // Structured name search: only resolves inside the fictional training registry (the server enforces that).
  const lk = raw.match(/^(lookup|look up|lei|cve|doi|ror|recall|fr doc|domain|rdap|whois)[:\s]+(\S{4,120})$/i);
  if (lk && providerForIdentifier(/^cve$/i.test(lk[1]!) && !/^cve-/i.test(lk[2]!) ? `CVE-${lk[2]}` : lk[2]!)) return { kind: "lookup", ref: /^cve$/i.test(lk[1]!) && !/^cve-/i.test(lk[2]!) ? `CVE-${lk[2]}` : lk[2]! };
  const nm = raw.match(/^(name|registry|subject)[:\s]+(.{3,80})$/i);
  if (nm) return { kind: "lookup", ref: nm[2]!.trim() };

  const need = (a: TerminalAction): TerminalAction => (ctx.hasResults ? a : { kind: "needs-results", wanted: ACTION_LABEL[a.kind] });
  if (has(t, /\b(original|underlying|primary)\s+sources?\b|^(show|list|open)\s+(me\s+)?(the\s+)?sources\b|\bwhere did (this|that|it) come from\b/)) return need({ kind: "sources" });
  if (has(t, /\bcompare\b|\bside by side\b|\bdifferences? between\b/)) return need({ kind: "compare" });
  if (has(t, /\b(investigation\s+)?board\b|\bevidence wall\b|\bworkspace\b|\barrange\b|\blay (it|them) out\b/)) {
    const layout: BoardLayout | undefined = has(t, /\b(by source|source families|group by source)\b/) ? "source" : has(t, /\b(chronolog|by time|in order)\b/) ? "chronology" : has(t, /\b(around the question|radial)\b/) ? "radial" : undefined;
    return need({ kind: "board", ...(layout ? { layout } : {}) });
  }
  if (has(t, /\btimeline\b|\bchronology\b|\bsequence of events\b|\bwhen did\b/)) return need({ kind: "timeline" });
  if (has(t, /\b(map|where (is|was|are|were) (it|this|that|they))\b|\bshow (it|them) on\b/)) return need({ kind: "map" });
  if (has(t, /\b(unverified|unconfirmed|not (yet )?(verified|confirmed)|disputed|remains? (unknown|open))\b/)) return need({ kind: "unverified" });
  if (has(t, /\b(summari[sz]e|summary|what do we know|key findings|bottom line)\b/)) return need({ kind: "summarize" });
  if (has(t, /\b(briefing|brief me|write (it|this) up)\b|\b(generate|create|draft|make)\s+(a\s+|the\s+)?(cited\s+)?report\b/)) return need({ kind: "briefing" });
  if (/^(more|next|show more|more results|next page)$/.test(t)) return need({ kind: "more" });

  // Everything else is a search. "this incident" resolves to the analyst's current focus, and says so.
  let text = raw.replace(STRIP_SEARCH, "");
  let usedContext = false;
  if (CONTEXT_REF.test(text) && ctx.focusTitle) {
    const topic = ctx.focusTitle.split(/\s+/).slice(0, 10).join(" ");
    text = text.replace(CONTEXT_REF, "").replace(/\b(public|reports?|posts?|news|articles?|about|on|for|regarding)\b/gi, " ").trim();
    text = norm(`${topic} ${text}`);
    usedContext = true;
  }
  return { kind: "search", text: text || raw, mode: modeFor(t), usedContext };
}
