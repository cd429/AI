import { describe, expect, it } from "vitest";
import { hostAllowed, isPrivateAddress, safeFetch } from "@/lib/safe-http";

const pub = async () => ["93.184.216.34"];
const ok = (body: string, init: ResponseInit = {}) => new Response(body, { status: 200, headers: { "content-type": "application/json" }, ...init });

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fc00::1", "fe80::1", "100.64.0.1", "::ffff:127.0.0.1"])("%s is private", (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(["8.8.8.8", "93.184.216.34", "2606:4700::1111"])("%s is public", (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe("hostAllowed", () => {
  it("matches exact hosts only", () => {
    expect(hostAllowed("earthquake.usgs.gov", ["earthquake.usgs.gov"])).toBe(true);
    expect(hostAllowed("evil-earthquake.usgs.gov.attacker.com", ["earthquake.usgs.gov"])).toBe(false);
  });
});

describe("safeFetch", () => {
  const base = { allowedHosts: ["api.example.org"], resolver: pub };
  it("rejects plain http", async () => {
    await expect(safeFetch("http://api.example.org/x", { ...base, fetchImpl: async () => ok("{}") })).rejects.toMatchObject({ code: expect.any(String) });
  });
  it("rejects hosts outside the allowlist", async () => {
    await expect(safeFetch("https://other.example.org/x", { ...base, fetchImpl: async () => ok("{}") })).rejects.toBeTruthy();
  });
  it("rejects hosts that resolve to private addresses (SSRF)", async () => {
    await expect(safeFetch("https://api.example.org/x", { ...base, resolver: async () => ["169.254.169.254"], fetchImpl: async () => ok("{}") })).rejects.toBeTruthy();
  });
  it("re-checks redirects and blocks one to a disallowed host", async () => {
    const f = async () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data" } });
    await expect(safeFetch("https://api.example.org/x", { ...base, fetchImpl: f as typeof fetch })).rejects.toBeTruthy();
  });
  it("enforces the byte cap", async () => {
    await expect(safeFetch("https://api.example.org/x", { ...base, maxBytes: 10, fetchImpl: async () => ok("x".repeat(1000)) })).rejects.toBeTruthy();
  });
  it("returns the body for an allowed https host", async () => {
    const r = await safeFetch("https://api.example.org/x", { ...base, fetchImpl: async () => ok('{"a":1}') });
    expect(r.status).toBe(200);
  });
});
