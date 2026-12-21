import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate";
import { closePool, q1 } from "@/lib/db";
import { seedDemo } from "@/modules/demo/seed";
import { createRun, getResults, makePlan } from "@/modules/search/engine";
import { getRecord } from "@/modules/events/queries";
import { applyRetention, decideDeletion, getGovernance, redact, requestDeletion, setGovernance, setProtected, DEFAULT_GOVERNANCE } from "@/modules/governance/service";
import { requirePerm } from "@/modules/governance/guard";
import { can } from "@/modules/governance/permissions";
import type { RequestContext } from "@/lib/context";
import { demo, live } from "./helpers";

beforeAll(async () => {
  await migrate(() => {});
  await seedDemo({ reset: true });
}, 60_000);
afterAll(async () => {
  await closePool();
});

const as = (ctx: RequestContext, role: RequestContext["role"], purpose: string | null = ctx.purpose): RequestContext => ({ ...ctx, role, purpose });

describe("roles", () => {
  it("enforces the permission matrix", () => {
    expect(can("auditor", "search")).toBe(false);
    expect(can("auditor", "view_audit")).toBe(true);
    expect(can("analyst", "approve_delete")).toBe(false);
    expect(() => requirePerm(as(live, "viewer"), "redact")).toThrow(/permission/);
    expect(() => requirePerm(as(live, "owner"), "approve_delete")).not.toThrow();
  });
});

describe("documented purpose", () => {
  it("is required for live searches by default and recorded on the run and audit", async () => {
    expect((await getGovernance("ws_live")).requirePurpose).toBe(true);
    const plan = await makePlan(live, "earthquake", {});
    await expect(createRun(as(live, "owner", null), plan)).rejects.toThrow(/purpose/i);
    await expect(createRun(as(live, "auditor"), plan)).rejects.toThrow(/permission/);
    // Training workspace does not require it.
    const id = await createRun(as(demo, "owner", null), await makePlan(demo, "flood", {}));
    expect(id).toBeTruthy();
  });
  it("can be switched off by an administrator", async () => {
    await setGovernance(live, { ...DEFAULT_GOVERNANCE, requirePurpose: false });
    expect((await getGovernance("ws_live")).requirePurpose).toBe(false);
    await setGovernance(live, DEFAULT_GOVERNANCE);
  });
});

describe("protected records, redaction and deletion", () => {
  const ctx = demo;
  const target = () => q1<{ id: string }>(`SELECT id FROM source_records WHERE workspace_id = 'ws_demo' AND synthetic ORDER BY id LIMIT 1`).then((r) => r!.id);

  it("hides protected records from roles without view_protected", async () => {
    const id = await target();
    await expect(setProtected(ctx, id, true, "")).rejects.toThrow(/reason/);
    await setProtected(ctx, id, true, "Contains personal data");
    await expect(getRecord(as(ctx, "analyst"), id)).rejects.toThrow(/protected/);
    const r = await getRecord(as(ctx, "investigator"), id);
    expect((r.record as { protected: boolean }).protected).toBe(true);
    const run = await createRun(as(ctx, "analyst"), await makePlan(ctx, "Harbor County", {}));
    const res = await getResults(as(ctx, "analyst"), run, { limit: 100 });
    expect(res.items.some((x) => (x as { id: string }).id === id)).toBe(false);
    await setProtected(ctx, id, false, null);
  });

  it("redacts irreversibly and logs the redaction", async () => {
    const id = await target();
    await redact(ctx, id, "excerpt", "Not needed for this inquiry");
    const r = await getRecord(ctx, id);
    expect((r.record as { excerpt: string }).excerpt).toBe("[REDACTED]");
    expect(r.redactions.length).toBeGreaterThan(0);
    const a = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM audit_events WHERE action = 'record.redact' AND target_id = $1`, [id]);
    expect(a!.n).toBeGreaterThan(0);
  });

  it("deletes only after a separate approval step", async () => {
    const id = await target();
    const req = await requestDeletion(ctx, "record", id, "Duplicate of another record");
    expect(req.status).toBe("pending");
    expect((await q1(`SELECT id FROM source_records WHERE id = $1`, [id]))).toBeTruthy();
    const out = await decideDeletion(ctx, req.id, "approve");
    expect(out.status).toBe("executed");
    expect(await q1(`SELECT id FROM source_records WHERE id = $1`, [id])).toBeNull();
    await expect(decideDeletion(ctx, req.id, "approve")).rejects.toThrow(/already/);
  });

  it("applies retention and keeps audit at least a year", async () => {
    const out = await applyRetention(ctx);
    expect(out.policy.auditDays).toBeGreaterThanOrEqual(365);
    expect(typeof out.removed.searchRuns).toBe("number");
  });

  it("is tenant-isolated: live context cannot act on training records", async () => {
    const id = (await q1<{ id: string }>(`SELECT id FROM source_records WHERE workspace_id = 'ws_demo' LIMIT 1`))!.id;
    await expect(setProtected(live, id, true, "cross-tenant attempt")).rejects.toThrow(/not found/i);
    await expect(requestDeletion(live, "record", id, "cross-tenant attempt")).rejects.toThrow(/not found/i);
  });
});
