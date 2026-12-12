import { describe, expect, it } from "vitest";
import { containsSecret, excerpt, redact } from "@/engine/redact";

describe("secret redaction", () => {
  const samples = [
    "const k = 'sk_live_51Habcdefghijklmnop';",
    "whsec_abcdefghijklmnop",
    "token = ghp_abcdefghijklmnopqrstuvwxyz0123",
    "AKIAABCDEFGHIJKLMNOP",
    "OPENAI=sk-proj-abcdefghijklmnopqrstuvwx",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----",
    "postgres://admin:hunter2pass@db.example.com:5432/app",
    "DATABASE_URL=postgres://u:p@h/db",
    "API_KEY: 'abcd1234efgh'",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
  ];
  for (const s of samples) {
    it(`redacts: ${s.slice(0, 24)}`, () => {
      expect(containsSecret(s)).toBe(true);
      const r = redact(s);
      expect(r).toContain("REDACTED");
      expect(containsSecret(r)).toBe(false);
    });
  }

  it("leaves ordinary code alone", () => {
    const code = 'export const MAX_TOKENS = 100;\nconst url = process.env.STRIPE_SECRET_KEY;';
    expect(redact(code)).toBe(code);
    expect(containsSecret(code)).toBe(false);
  });

  it("redacts before clipping excerpts", () => {
    const e = excerpt("x".repeat(190) + " sk_live_abcdefghijklmnop", 200);
    expect(e).not.toMatch(/sk_live_abcd/);
  });
});
