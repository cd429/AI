import { describe, expect, it } from "vitest";
import { govuk, mastodon, wikipedia, bbcWorld, hashtagFor, cleanTerms } from "@/modules/sources/adapters/discovery";

const ctx = { now: new Date("2026-12-21T12:00:00Z"), credentials: {}, query: { terms: ["coastal flooding", "<script>"] } };

describe("discovery adapters", () => {
  it("never puts raw markup or URL syntax into requests", () => {
    expect(cleanTerms(ctx)).toEqual(["coastal flooding", "script"]);
    expect(hashtagFor({ ...ctx, query: { terms: ["../admin?x=1"] } })).toBe("admin");
    expect(new URL(mastodon.request(ctx).url).pathname).toBe("/api/v1/timelines/tag/coastal");
    expect(new URL(govuk.request(ctx).url).host).toBe("www.gov.uk");
  });
  it("normalizes GOV.UK results as official publications with absolute links", () => {
    const r = govuk.normalize(JSON.stringify({ results: [{ title: "Flood guidance", description: "What to do", link: "/flood-guidance", public_timestamp: "2026-12-20T10:00:00Z", format: "guide", organisations: [{ title: "Environment Agency" }] }] }), ctx);
    expect(r.quarantined).toHaveLength(0);
    expect(r.candidates[0]).toMatchObject({ canonicalUrl: "https://www.gov.uk/flood-guidance", sourceType: "official", publisher: "Environment Agency" });
  });
  it("keeps Mastodon posts as unverified leads without author profile data, and skips non-public or sensitive posts", () => {
    const body = JSON.stringify([
      { id: "1", uri: "https://example.social/users/a/statuses/1", url: "https://example.social/@a/1", visibility: "public", sensitive: false, content: "<p>Water over the road at the pier</p>", created_at: "2026-12-21T10:00:00Z", language: "en", account: { username: "a", display_name: "Alice", note: "bio" } },
      { id: "2", uri: "u2", visibility: "unlisted", content: "x", created_at: "2026-12-21T10:00:00Z" },
      { id: "3", uri: "u3", visibility: "public", sensitive: true, content: "x", created_at: "2026-12-21T10:00:00Z" },
    ]);
    const r = mastodon.normalize(body, ctx);
    expect(r.candidates).toHaveLength(1);
    const c = r.candidates[0]!;
    expect(c.evidenceState).toBe("unverified");
    expect(JSON.stringify(c)).not.toMatch(/Alice|bio/);
  });
  it("labels Wikipedia as background reference with no event time", () => {
    const r = wikipedia.normalize(JSON.stringify({ query: { search: [{ pageid: 9, title: "Storm surge", snippet: "A <span>storm surge</span> is", timestamp: "2026-11-01T00:00:00Z" }] } }), ctx);
    expect(r.candidates[0]).toMatchObject({ sourceType: "reference", occurredStart: null, canonicalUrl: "https://en.wikipedia.org/wiki/Storm_surge" });
  });
  it("stores publisher RSS as headline + link only", () => {
    const xml = `<?xml version="1.0"?><rss><channel><item><title>Headline A</title><link>https://www.bbc.co.uk/news/a</link><description>Body text</description><pubDate>Sun, 21 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
    const r = bbcWorld.normalize(xml, ctx);
    expect(r.candidates[0]).toMatchObject({ title: "Headline A", excerpt: null, sourceType: "publisher" });
  });
  it("rejects malformed upstream bodies", () => {
    expect(() => govuk.normalize("not json", ctx)).toThrow(/malformed/);
  });
});
