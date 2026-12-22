import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Safe outbound HTTP client used by every connector.
 * - HTTPS only, explicit host allowlist per adapter
 * - DNS resolved and private/loopback/link-local/metadata addresses rejected
 * - redirects are not followed automatically; a redirect to a non-allowlisted host is denied
 * - response size cap, MIME check, timeout, conditional requests, Retry-After surfaced
 */

export type SafeFetchErrorCode =
  | "host_not_allowed"
  | "scheme_not_allowed"
  | "private_address"
  | "redirect_denied"
  | "too_large"
  | "bad_mime"
  | "timeout"
  | "rate_limited"
  | "http_error"
  | "network_error"
  | "collection_disabled";

export class SafeFetchError extends Error {
  constructor(
    public code: SafeFetchErrorCode,
    message: string,
    public meta: { status?: number; retryAfterSec?: number } = {},
  ) {
    super(message);
  }
}

export interface SafeFetchOptions {
  allowedHosts: readonly string[];
  maxBytes?: number;
  timeoutMs?: number;
  accept?: string;
  allowedMime?: RegExp;
  etag?: string | null;
  lastModified?: string | null;
  maxRedirects?: number;
  userAgent?: string;
  /** Non-2xx statuses a provider documents as a normal answer (e.g. openFDA returns 404 for "no matches"). */
  okStatuses?: readonly number[];
  /** POST with a JSON body, only for providers whose documented read API is POST (e.g. USAspending search). Redirects are not followed for POST. */
  jsonBody?: string;
  /** test hook: resolve hostnames without real DNS */
  resolver?: (host: string) => Promise<string[]>;
  fetchImpl?: typeof fetch;
}

export interface SafeFetchResult {
  status: number;
  notModified: boolean;
  body: string;
  contentType: string;
  etag: string | null;
  lastModified: string | null;
  finalUrl: string;
  bytes: number;
}

export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const p = ip.split(".").map(Number) as [number, number, number, number];
    const [a, b] = p;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    if (s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb")) return true; // link-local
    if (s.startsWith("fc") || s.startsWith("fd")) return true; // ULA
    if (s.startsWith("ff")) return true; // multicast
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return false;
  }
  return true; // not an IP => treat as unsafe
}

export function hostAllowed(host: string, allowed: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return allowed.some((a) => h === a.toLowerCase());
}

async function defaultResolver(host: string): Promise<string[]> {
  const res = await lookup(host, { all: true, verbatim: true });
  return res.map((r) => r.address);
}

async function checkUrl(url: URL, opts: SafeFetchOptions) {
  if (url.protocol !== "https:") throw new SafeFetchError("scheme_not_allowed", `Scheme ${url.protocol} is not allowed`);
  if (url.username || url.password) throw new SafeFetchError("host_not_allowed", "Credentials in URL are not allowed");
  if (url.port && url.port !== "443") throw new SafeFetchError("host_not_allowed", "Non-standard port is not allowed");
  if (isIP(url.hostname)) throw new SafeFetchError("host_not_allowed", "Literal IP hosts are not allowed");
  if (!hostAllowed(url.hostname, opts.allowedHosts)) {
    throw new SafeFetchError("host_not_allowed", `Host ${url.hostname} is not in this adapter's allowlist`);
  }
  const addrs = await (opts.resolver ?? defaultResolver)(url.hostname);
  if (addrs.length === 0) throw new SafeFetchError("network_error", "Host did not resolve");
  for (const a of addrs) {
    if (isPrivateAddress(a)) throw new SafeFetchError("private_address", "Host resolved to a private or reserved address");
  }
}

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const maxBytes = opts.maxBytes ?? 5_000_000;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const maxRedirects = opts.maxRedirects ?? 2;
  const doFetch = opts.fetchImpl ?? fetch;
  let url = new URL(rawUrl);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      await checkUrl(url, opts);
      const headers: Record<string, string> = {
        "User-Agent": opts.userAgent ?? "NEXAVRYN-personal-research/0.1",
        Accept: opts.accept ?? "application/json, application/geo+json, application/xml;q=0.9, */*;q=0.1",
        "Accept-Encoding": "gzip, deflate",
      };
      if (opts.jsonBody !== undefined) headers["Content-Type"] = "application/json";
      if (hop === 0 && opts.etag) headers["If-None-Match"] = opts.etag;
      if (hop === 0 && opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;
      let res: Response;
      try {
        res = await doFetch(url, opts.jsonBody !== undefined ? { method: "POST", body: opts.jsonBody, headers, redirect: "manual", signal: ctrl.signal } : { headers, redirect: "manual", signal: ctrl.signal });
      } catch (e) {
        if (ctrl.signal.aborted) throw new SafeFetchError("timeout", `Timed out after ${timeoutMs} ms`);
        throw new SafeFetchError("network_error", (e as Error).message.slice(0, 160));
      }
      if (res.status >= 300 && res.status < 400 && res.status !== 304) {
        const loc = res.headers.get("location");
        if (!loc) throw new SafeFetchError("redirect_denied", "Redirect without location");
        if (opts.jsonBody !== undefined) throw new SafeFetchError("redirect_denied", "Redirects are not followed for POST requests");
        const next = new URL(loc, url);
        if (!hostAllowed(next.hostname, opts.allowedHosts) || next.protocol !== "https:") {
          throw new SafeFetchError("redirect_denied", `Redirect to ${next.protocol}//${next.hostname} denied`);
        }
        url = next;
        continue;
      }
      if (res.status === 304) {
        return { status: 304, notModified: true, body: "", contentType: "", etag: opts.etag ?? null, lastModified: opts.lastModified ?? null, finalUrl: url.toString(), bytes: 0 };
      }
      if (res.status === 429 || res.status === 503) {
        const ra = res.headers.get("retry-after");
        let retryAfterSec: number | undefined;
        if (ra) {
          const n = Number(ra);
          retryAfterSec = Number.isFinite(n) ? n : Math.max(0, Math.round((Date.parse(ra) - Date.now()) / 1000));
        }
        throw new SafeFetchError(res.status === 429 ? "rate_limited" : "http_error", `Upstream returned ${res.status}`, { status: res.status, retryAfterSec });
      }
      if (!res.ok && !opts.okStatuses?.includes(res.status)) throw new SafeFetchError("http_error", `Upstream returned ${res.status}`, { status: res.status });
      const ct = res.headers.get("content-type") ?? "";
      if (opts.allowedMime && !opts.allowedMime.test(ct)) throw new SafeFetchError("bad_mime", `Unexpected content type ${ct.slice(0, 60)}`);
      const declared = Number(res.headers.get("content-length") ?? "0");
      if (declared > maxBytes) throw new SafeFetchError("too_large", `Declared size ${declared} exceeds ${maxBytes}`);
      // Stream with a running cap (protects against decompression bombs too: we count decoded bytes).
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new SafeFetchError("too_large", `Response exceeded ${maxBytes} bytes`);
          }
          chunks.push(value);
        }
      }
      const body = Buffer.concat(chunks).toString("utf8");
      return {
        status: res.status,
        notModified: false,
        body,
        contentType: ct,
        etag: res.headers.get("etag"),
        lastModified: res.headers.get("last-modified"),
        finalUrl: url.toString(),
        bytes: total,
      };
    }
    throw new SafeFetchError("redirect_denied", "Too many redirects");
  } finally {
    clearTimeout(timer);
  }
}
