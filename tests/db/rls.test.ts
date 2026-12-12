// Tenant-isolation tests against a real Postgres with the migrations applied.
// Requires TEST_DATABASE_ADMIN_URL (owner) and TEST_DATABASE_URL (role nexavryn_app).
// Skipped when they are not set.
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN = process.env.TEST_DATABASE_ADMIN_URL;
const APP = process.env.TEST_DATABASE_URL;

describe.skipIf(!ADMIN || !APP)("row level security", () => {
  const admin = new pg.Client({ connectionString: ADMIN });
  const app = new pg.Pool({ connectionString: APP, max: 2 });
  const ids: Record<string, string> = {};
  const tag = Date.now().toString(36);

  async function as<T>(userId: string | null, fn: (c: pg.PoolClient) => Promise<T>, system = false): Promise<T> {
    const c = await app.connect();
    try {
      await c.query("begin");
      if (system) await c.query("select set_config('app.system', 'on', true)");
      if (userId) await c.query("select set_config('app.user_id', $1, true)", [userId]);
      const r = await fn(c);
      await c.query("commit");
      return r;
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }

  beforeAll(async () => {
    await admin.connect();
    const mk = async (name: string) => (await admin.query("insert into users (email, password_hash) values ($1, 'x') returning id", [`${name}-${tag}@example.com`])).rows[0].id as string;
    ids.alice = await mk("alice");
    ids.bob = await mk("bob");
    ids.viewer = await mk("viewer");
    const org = async (slug: string) => (await admin.query("insert into organizations (name, slug) values ($1, $1) returning id", [`${slug}-${tag}`])).rows[0].id as string;
    ids.orgA = await org("org-a");
    ids.orgB = await org("org-b");
    await admin.query("insert into organization_members values ($1, $2, 'owner'), ($3, $4, 'owner'), ($1, $5, 'viewer')", [ids.orgA, ids.alice, ids.orgB, ids.bob, ids.viewer]);
    ids.appB = (await admin.query("insert into applications (organization_id, name) values ($1, 'Secret B app') returning id", [ids.orgB])).rows[0].id;
    ids.appA = (await admin.query("insert into applications (organization_id, name) values ($1, 'A app') returning id", [ids.orgA])).rows[0].id;
  });

  afterAll(async () => {
    await admin.query("delete from organizations where id = any($1)", [[ids.orgA, ids.orgB]]);
    await admin.query("delete from users where id = any($1)", [[ids.alice, ids.bob, ids.viewer]]);
    await admin.end();
    await app.end();
  });

  it("a user sees only their own organization's applications", async () => {
    const rows = await as(ids.alice, async (c) => (await c.query("select name from applications")).rows);
    expect(rows.map((r) => r.name)).toEqual(["A app"]);
  });

  it("explicitly selecting another tenant's row returns nothing", async () => {
    const rows = await as(ids.alice, async (c) => (await c.query("select * from applications where id = $1", [ids.appB])).rows);
    expect(rows).toHaveLength(0);
  });

  it("cannot insert into another organization", async () => {
    await expect(as(ids.alice, (c) => c.query("insert into applications (organization_id, name) values ($1, 'x')", [ids.orgB]))).rejects.toThrow(/row-level security/);
  });

  it("cannot update or delete another organization's rows", async () => {
    const upd = await as(ids.alice, (c) => c.query("update applications set name = 'pwned' where id = $1", [ids.appB]));
    const del = await as(ids.alice, (c) => c.query("delete from applications where id = $1", [ids.appB]));
    expect(upd.rowCount).toBe(0);
    expect(del.rowCount).toBe(0);
    expect((await admin.query("select name from applications where id = $1", [ids.appB])).rows[0].name).toBe("Secret B app");
  });

  it("viewers can read but not write", async () => {
    const rows = await as(ids.viewer, async (c) => (await c.query("select name from applications")).rows);
    expect(rows.map((r) => r.name)).toEqual(["A app"]);
    await expect(as(ids.viewer, (c) => c.query("insert into applications (organization_id, name) values ($1, 'v')", [ids.orgA]))).rejects.toThrow(/row-level security/);
  });

  it("anonymous connections see no tenant data and no users", async () => {
    expect((await as(null, async (c) => (await c.query("select * from applications")).rows)).length).toBe(0);
    expect((await as(null, async (c) => (await c.query("select * from users")).rows)).length).toBe(0);
  });

  it("users can read only their own user row; sessions are system-only", async () => {
    const users = await as(ids.alice, async (c) => (await c.query("select id from users")).rows);
    expect(users.map((u) => u.id)).toEqual([ids.alice]);
    expect((await as(ids.alice, async (c) => (await c.query("select * from sessions")).rows)).length).toBe(0);
  });

  it("a user cannot add themselves to another organization", async () => {
    await expect(as(ids.alice, (c) => c.query("insert into organization_members values ($1, $2, 'owner')", [ids.orgB, ids.alice]))).rejects.toThrow(/row-level security/);
  });

  it("audit entries can only be written for yourself", async () => {
    await expect(as(ids.alice, (c) => c.query("insert into audit_logs (organization_id, actor_id, action) values ($1, $2, 'x')", [ids.orgA, ids.bob]))).rejects.toThrow(/row-level security/);
  });

  it("system context can see everything (trusted server code only)", async () => {
    const n = await as(null, async (c) => (await c.query("select count(*)::int as n from applications where id = any($1)", [[ids.appA, ids.appB]])).rows[0].n, true);
    expect(n).toBe(2);
  });
});
