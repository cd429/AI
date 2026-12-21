/* eslint-disable @typescript-eslint/no-explicit-any -- raw third-party JSON/XML is untyped here; every candidate is validated by the zod Candidate schema in collect() before use. */
import { XMLParser } from "fast-xml-parser";
import type { AdapterContext, SourceAdapter, SourceRights } from "../types";
import { clip, collect, parseJson, safeUrl, stripHtml, toIso } from "./util";

/**
 * Query-driven discovery adapters: official reference search (GOV.UK), encyclopedic background (Wikipedia),
 * publisher headline feeds (metadata + link only) and one public community source (Mastodon hashtag timeline).
 * Every adapter is bounded (one request per run), uses documented public endpoints, and stores no account data.
 */

function ua(ctx: AdapterContext) {
  const contact = ctx.contact?.trim();
  return contact ? `NEXAVRYN-personal-research/0.2 (${contact})` : "NEXAVRYN-personal-research/0.2";
}

const base = { modes: ["public-research"] as const, runnable: true, credentialNames: [] as const };

/** Keep only plain search words; never pass raw user text into a URL path. */
export function cleanTerms(ctx: AdapterContext, max = 6): string[] {
  return (ctx.query?.terms ?? [])
    .map((t) => t.replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 1)
    .slice(0, max);
}

// ---------------- GOV.UK search (official UK government content) ----------------
const OGL: SourceRights = {
  cache: true,
  excerpt: true,
  export: true,
  modelProcessing: true,
  embedding: true,
  translation: true,
  attribution: "Contains public sector information licensed under the Open Government Licence v3.0 (GOV.UK)",
  basis: "GOV.UK content is published under the Open Government Licence v3.0 unless stated otherwise.",
};

export const govuk: SourceAdapter = {
  manifest: {
    ...base,
    id: "govuk-search",
    name: "GOV.UK search (UK government publications)",
    family: "UK Government",
    tier: "P1",
    category: "advisory",
    description: "Keyword search over official UK government guidance, news and announcements.",
    docsUrl: "https://docs.publishing.service.gov.uk/repos/search-api.html",
    termsUrl: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    hosts: ["www.gov.uk"],
    access: "open",
    approvedUse: "Official public statements and guidance (owner approved 2026-12-21).",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 from build container 2026-12-21 (search.json?q=flooding).",
    cadenceSec: 0,
    staleAfterSec: 86400,
    rateLimit: "Fair use; one request per search.",
    rights: OGL,
    capabilities: { keywordSearch: "native", dateFilter: "local-filter", geographic: "none", history: "Full GOV.UK index", language: "en" },
    cannot: "UK government content only; not local authority sites; no event geometry.",
  },
  request: (ctx) => {
    const qstr = cleanTerms(ctx).join(" ") || "emergency";
    return {
      url: `https://www.gov.uk/api/search.json?q=${encodeURIComponent(qstr)}&count=25&fields=title,description,link,public_timestamp,format,organisations`,
      fetch: { userAgent: ua(ctx), maxBytes: 1_500_000, timeoutMs: 10000 },
    };
  },
  normalize(body) {
    const d = parseJson(body) as { results?: any[] };
    return collect(Array.isArray(d.results) ? d.results : [], (r) => {
      const link = String(r.link ?? "");
      const url = link.startsWith("/") ? `https://www.gov.uk${link}` : safeUrl(link);
      const org = Array.isArray(r.organisations) && r.organisations[0]?.title ? String(r.organisations[0].title) : "GOV.UK";
      const t = toIso(r.public_timestamp);
      return {
        externalId: link || String(r.title),
        canonicalUrl: url,
        publisher: org.slice(0, 200),
        sourceType: "official",
        category: String(r.format ?? "publication").slice(0, 60),
        title: stripHtml(String(r.title ?? "")).slice(0, 480) || "(untitled)",
        excerpt: clip(stripHtml(String(r.description ?? "")), 600),
        language: "en",
        publishedAt: t,
        sourceUpdatedAt: t,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "mentioned",
        locationLabel: "United Kingdom (issuer)",
        geometry: null,
        evidenceState: "reported",
        rawMeta: { format: r.format ?? null },
      };
    });
  },
};

// ---------------- Wikipedia search (background reference) ----------------
export const wikipedia: SourceAdapter = {
  manifest: {
    ...base,
    id: "wikipedia",
    name: "Wikipedia search (background reference)",
    family: "Wikimedia",
    tier: "P1",
    category: "reference",
    description: "Encyclopedic background with revision timestamps. Labeled as reference, never as event evidence.",
    docsUrl: "https://www.mediawiki.org/wiki/API:Search",
    termsUrl: "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use",
    hosts: ["en.wikipedia.org"],
    access: "open",
    approvedUse: "Background reference only (owner approved 2026-12-21).",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "Not reachable from build container (host not allowlisted); verified from deployed host instead.",
    cadenceSec: 0,
    staleAfterSec: 7 * 86400,
    rateLimit: "Wikimedia API etiquette: identify with User-Agent, serial requests.",
    rights: {
      cache: true,
      excerpt: true,
      export: true,
      modelProcessing: true,
      embedding: false,
      translation: true,
      attribution: "Wikipedia contributors, CC BY-SA 4.0",
      basis: "Text is CC BY-SA 4.0; short snippets with attribution and link.",
    },
    capabilities: { keywordSearch: "native", dateFilter: "none", geographic: "none", history: "Current revision", language: "en" },
    cannot: "Not a news source; articles can change; never treated as proof of an event.",
  },
  request: (ctx) => {
    const qstr = cleanTerms(ctx).join(" ") || "emergency management";
    return {
      url: `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(qstr)}&srlimit=8&srprop=snippet%7Ctimestamp&format=json&formatversion=2`,
      fetch: { userAgent: ua(ctx), maxBytes: 500_000, timeoutMs: 8000 },
    };
  },
  normalize(body) {
    const d = parseJson(body) as { query?: { search?: any[] } };
    return collect(d.query?.search ?? [], (r) => {
      const title = String(r.title ?? "");
      const t = toIso(r.timestamp);
      return {
        externalId: `enwiki:${r.pageid ?? title}`,
        canonicalUrl: safeUrl(`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`),
        publisher: "Wikipedia",
        sourceType: "reference",
        category: "reference",
        title: title.slice(0, 480) || "(untitled)",
        excerpt: clip(stripHtml(String(r.snippet ?? "")), 400),
        language: "en",
        publishedAt: null,
        sourceUpdatedAt: t,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "unknown",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "reported",
        rawMeta: { kind: "background-reference", revisionTimestamp: t },
      };
    });
  },
};

// ---------------- Mastodon public hashtag timeline (community leads) ----------------
export function hashtagFor(ctx: AdapterContext): string {
  const words = cleanTerms(ctx, 3).flatMap((t) => t.split(" "));
  const tag = (words[0] ?? "news").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 60);
  return tag || "news";
}

export const mastodon: SourceAdapter = {
  manifest: {
    ...base,
    id: "mastodon",
    name: "Mastodon public hashtag timeline (mastodon.social)",
    family: "Mastodon",
    tier: "P1",
    category: "community",
    description: "Public posts carrying a hashtag on the mastodon.social instance. Posts are unverified leads, not evidence. Not the whole Fediverse.",
    docsUrl: "https://docs.joinmastodon.org/methods/timelines/#tag",
    termsUrl: "https://mastodon.social/about",
    hosts: ["mastodon.social"],
    access: "open",
    approvedUse: "Public topic discovery only (owner approved 2026-12-21). No account profiling.",
    reviewState: "reviewed",
    reviewedAt: "2026-12-21",
    probeResult: "HTTP 200 unauthenticated from build container 2026-12-21 (timelines/tag/flooding).",
    cadenceSec: 0,
    staleAfterSec: 3600,
    rateLimit: "300 requests / 5 min per IP (documented default); one request per search.",
    rights: {
      cache: true,
      excerpt: true,
      export: false,
      modelProcessing: false,
      embedding: false,
      translation: false,
      attribution: "Public post on mastodon.social; rights remain with the author",
      basis: "Publicly visible post; short snippet and link only, no author profile data retained.",
    },
    capabilities: { keywordSearch: "native", dateFilter: "local-filter", geographic: "none", history: "Recent posts on the instance's tag timeline", language: "multilingual" },
    cannot: "Searches one hashtag on one instance; no full-text Fediverse search; no author profiling; posts are unverified.",
  },
  request: (ctx) => ({
    url: `https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(hashtagFor(ctx))}?limit=30`,
    fetch: { userAgent: ua(ctx), maxBytes: 1_500_000, timeoutMs: 8000 },
  }),
  normalize(body) {
    const d = parseJson(body);
    return collect(Array.isArray(d) ? d : [], (p) => {
      if (p.visibility !== "public" || p.sensitive) return null; // only public, non-sensitive posts
      const text = stripHtml(String(p.content ?? ""));
      if (!text) return null;
      const t = toIso(p.created_at);
      let host = "mastodon.social";
      try {
        host = new URL(String(p.url ?? p.uri)).hostname;
      } catch {
        /* keep default */
      }
      return {
        externalId: String(p.uri ?? p.id),
        canonicalUrl: safeUrl(p.url ?? p.uri),
        publisher: `Public post via ${host}`.slice(0, 200),
        sourceType: "community",
        category: "community post",
        title: clip(text, 200) ?? "(post)",
        excerpt: clip(text, 500),
        language: String(p.language ?? "und").slice(0, 12).toLowerCase().padEnd(2, "d"),
        publishedAt: t,
        sourceUpdatedAt: toIso(p.edited_at) ?? t,
        occurredStart: null,
        occurredEnd: null,
        occurredPrecision: "published-only",
        locationType: "unlocated",
        locationLabel: null,
        geometry: null,
        evidenceState: "unverified",
        rawMeta: { tags: Array.isArray(p.tags) ? p.tags.map((x: any) => String(x.name)).slice(0, 10) : [], reblogs: Number(p.reblogs_count ?? 0) },
      };
    });
  },
};

// ---------------- Publisher headline feeds (RSS; metadata + link only) ----------------
const xml = new XMLParser({ ignoreAttributes: false, processEntities: false, htmlEntities: false });

function rssAdapter(o: { id: string; name: string; family: string; host: string; url: string; terms: string; attribution: string }): SourceAdapter {
  return {
    manifest: {
      ...base,
      id: o.id,
      name: o.name,
      family: o.family,
      tier: "P1",
      category: "news",
      description: `Latest headlines and links from ${o.family}. Headline + link only; article text stays with the publisher.`,
      docsUrl: o.terms,
      termsUrl: o.terms,
      hosts: [o.host],
      access: "open",
      approvedUse: "Headline and link discovery for personal research.",
      reviewState: "reviewed",
      reviewedAt: "2026-12-21",
      probeResult: "Host not allowlisted in build container; verified from deployed host.",
      cadenceSec: 1800,
      staleAfterSec: 7200,
      rateLimit: "One feed request per cadence; conditional GET.",
      rights: { cache: true, excerpt: false, export: true, modelProcessing: false, embedding: false, translation: false, attribution: o.attribution, basis: "Publisher RSS offered for personal, non-commercial use; headline and link only." },
      capabilities: { keywordSearch: "local-filter", dateFilter: "local-filter", geographic: "none", history: "Current feed window", language: "en" },
      cannot: "Article bodies; anything older than the current feed window.",
    },
    request: (ctx) => ({ url: o.url, fetch: { userAgent: ua(ctx), maxBytes: 2_000_000, timeoutMs: 8000 } }),
    normalize(body) {
      let doc: any;
      try {
        doc = xml.parse(body);
      } catch {
        throw new Error("malformed XML from upstream");
      }
      const items = doc?.rss?.channel?.item;
      const list = Array.isArray(items) ? items : items ? [items] : [];
      return collect(list, (it) => {
        const link = safeUrl(typeof it.link === "string" ? it.link : it.guid?.["#text"] ?? it.guid);
        const t = toIso(it.pubDate);
        return {
          externalId: String(link ?? it.title),
          canonicalUrl: link,
          publisher: o.family,
          sourceType: "publisher",
          category: "news",
          title: stripHtml(String(it.title ?? "")).slice(0, 480) || "(untitled)",
          excerpt: null,
          language: "en",
          publishedAt: t,
          sourceUpdatedAt: t,
          occurredStart: null,
          occurredEnd: null,
          occurredPrecision: "published-only",
          locationType: "unlocated",
          locationLabel: null,
          geometry: null,
          evidenceState: "reported",
          rawMeta: {},
        };
      });
    },
  };
}

export const bbcWorld = rssAdapter({
  id: "bbc-world-rss",
  name: "BBC News world headlines (RSS)",
  family: "BBC News",
  host: "feeds.bbci.co.uk",
  url: "https://feeds.bbci.co.uk/news/world/rss.xml",
  terms: "https://www.bbc.co.uk/usingthebbc/terms/",
  attribution: "BBC News",
});

export const nprNews = rssAdapter({
  id: "npr-news-rss",
  name: "NPR News headlines (RSS)",
  family: "NPR",
  host: "feeds.npr.org",
  url: "https://feeds.npr.org/1001/rss.xml",
  terms: "https://www.npr.org/about-npr/179876898/terms-of-use",
  attribution: "NPR",
});

export const DISCOVERY_ADAPTERS: SourceAdapter[] = [govuk, wikipedia, mastodon, bbcWorld, nprNews];
