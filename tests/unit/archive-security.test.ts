import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { ArchiveError, DEFAULT_LIMITS, extractArchive, isSensitivePath, normaliseEntryName } from "@/engine/archive";

const zip = (files: Record<string, string | Uint8Array>, opts: Parameters<typeof zipSync>[1] = {}) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])), opts);

function codeOf(fn: () => unknown): string | null {
  try { fn(); return null; } catch (e) { return e instanceof ArchiveError ? e.code : `other:${(e as Error).message}`; }
}

describe("archive safety", () => {
  it("extracts a normal archive and strips a single root folder", () => {
    const a = extractArchive(zip({ "proj/package.json": "{}", "proj/src/a.ts": "export {}" }));
    expect(a.rootName).toBe("proj");
    expect([...a.files.keys()].sort()).toEqual(["package.json", "src/a.ts"]);
  });

  it("rejects non-zip input", () => {
    expect(codeOf(() => extractArchive(strToU8("hello, definitely not a zip file at all".repeat(3))))).toBe("not_zip");
  });

  it("rejects archives over the size limit", () => {
    expect(codeOf(() => extractArchive(new Uint8Array(1000), { ...DEFAULT_LIMITS, maxArchiveBytes: 500 }))).toBe("archive_too_large");
  });

  it("rejects zip bombs by total decompressed size", () => {
    const big = new Uint8Array(400_000); // compresses to almost nothing
    const z = zip({ "a.txt": big, "b.txt": big, "c.txt": big }, { level: 9 });
    expect(z.length).toBeLessThan(5_000);
    expect(codeOf(() => extractArchive(z, { ...DEFAULT_LIMITS, maxTotalBytes: 1_000_000 }))).toBe("archive_bomb");
  });

  it("rejects too many entries", () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 30; i++) files[`f${i}.txt`] = "x";
    expect(codeOf(() => extractArchive(zip(files), { ...DEFAULT_LIMITS, maxEntries: 10 }))).toBe("too_many_entries");
  });

  it("skips path traversal and absolute paths", () => {
    expect(normaliseEntryName("../../etc/passwd")).toEqual({ reason: "path traversal" });
    expect(normaliseEntryName("a/../../b")).toEqual({ reason: "path traversal" });
    expect(normaliseEntryName("/etc/passwd")).toEqual({ reason: "absolute path" });
    expect(normaliseEntryName("C:\\Windows\\x")).toEqual({ reason: "absolute path" });
    expect(normaliseEntryName("bad\u0000name")).toEqual({ reason: "control characters in name" });
    expect(normaliseEntryName("a".repeat(400))).toEqual({ reason: "path too long" });
    const a = extractArchive(zip({ "../evil.sh": "rm -rf", "ok.txt": "fine" }));
    expect([...a.files.keys()]).toEqual(["ok.txt"]);
    expect(a.warnings.some((w) => w.code === "unsafe_entry")).toBe(true);
  });

  it("skips symbolic links without reading them", () => {
    const z = zipSync({ "link": [strToU8("/etc/passwd"), { os: 3, attrs: (0o120777 << 16) >>> 0 }], "ok.txt": strToU8("ok") });
    const a = extractArchive(z);
    expect(a.files.has("link")).toBe(false);
    expect(a.warnings.some((w) => w.code === "symlink_skipped")).toBe(true);
  });

  it("never reads sensitive files but records them", () => {
    const a = extractArchive(zip({ ".env": "STRIPE_SECRET_KEY=sk_live_abcdefgh12345678", ".env.example": "STRIPE_SECRET_KEY=", "keys/server.pem": "-----BEGIN PRIVATE KEY-----", "src/a.ts": "x" }));
    expect(a.files.has(".env")).toBe(false);
    expect(a.files.has("keys/server.pem")).toBe(false);
    expect(a.files.has(".env.example")).toBe(true);
    expect(a.excludedSensitive.sort()).toEqual([".env", "keys/server.pem"]);
    for (const v of a.files.values()) expect(v).not.toContain("sk_live_");
  });

  it("classifies sensitive paths", () => {
    for (const p of [".env", ".env.local", ".env.production", "id_rsa", "credentials.json", ".npmrc", "gcp-service-account.json", "infra/terraform.tfstate", "cert.p12"]) expect(isSensitivePath(p), p).toBe(true);
    for (const p of [".env.example", ".env.sample", "src/env.ts", "README.md", "keyboard.ts"]) expect(isSensitivePath(p), p).toBe(false);
  });

  it("ignores dependency and build folders and binary files", () => {
    const a = extractArchive(zip({ "node_modules/x/index.js": "x", ".git/config": "x", ".next/a.js": "x", "logo.png": new Uint8Array([1, 2, 3]), "src/a.ts": "a" }));
    expect([...a.files.keys()]).toEqual(["src/a.ts"]);
  });

  it("skips individual files above the per-file limit", () => {
    const a = extractArchive(zip({ "big.txt": "x".repeat(5000), "small.txt": "y" }), { ...DEFAULT_LIMITS, maxFileBytes: 1000 });
    expect(a.files.has("big.txt")).toBe(false);
    expect(a.files.has("small.txt")).toBe(true);
  });
});
