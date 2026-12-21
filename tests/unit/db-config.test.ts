import { describe, expect, it } from "vitest";
import { connectionConfig } from "@/lib/db";

describe("database connection TLS policy", () => {
  it("uses plain TCP only for loopback databases", () => {
    expect(connectionConfig("postgres://u:p@127.0.0.1:54710/meridian").ssl).toBe(false);
    expect(connectionConfig("postgres://u:p@localhost/meridian").ssl).toBe(false);
  });
  it("requires verified TLS for remote hosts and strips sslmode overrides", () => {
    const c = connectionConfig("postgres://u:p@pooler.example.com:5432/postgres?sslmode=no-verify&application_name=x");
    expect(c.ssl).not.toBe(false);
    expect(c.ssl && c.ssl.rejectUnauthorized).toBe(true);
    expect(c.ssl && c.ssl.ca.some((x) => x.includes("BEGIN CERTIFICATE"))).toBe(true);
    expect(c.connectionString).not.toContain("sslmode");
    expect(c.connectionString).toContain("application_name=x");
  });
});
