import { getSessionUser } from "@/lib/auth/session";
import { withSystem, withUser } from "@/lib/db";
import { attachment } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

/** Personal data export (JSON). Never includes password hashes, session tokens or other secrets. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await rateLimit(`account-export:${user.id}`, 5, 3600))) return Response.json({ error: "Too many exports. Try again later." }, { status: 429 });
  const profile = await withSystem(async (tx) => (await tx.query("select id, email, display_name, email_verified_at, created_at from users where id = $1", [user.id])).rows[0]);
  const data = await withUser(user.id, async (tx) => {
    const orgs = (await tx.query(
      `select o.id, o.name, o.slug, o.is_personal, m.role, o.created_at from organization_members m join organizations o on o.id = m.organization_id where m.user_id = $1`,
      [user.id],
    )).rows;
    const out = [];
    for (const o of orgs) {
      const apps = (await tx.query("select * from applications where organization_id = $1", [o.id])).rows;
      const snapshots = (await tx.query("select id, application_id, sequence, label, source, created_at, blueprint from repository_snapshots where organization_id = $1 order by application_id, sequence", [o.id])).rows;
      const changes = (await tx.query("select * from application_changes where organization_id = $1", [o.id])).rows;
      const risks = (await tx.query("select * from risk_findings where organization_id = $1", [o.id])).rows;
      const ownership = (await tx.query("select * from service_ownership where organization_id = $1", [o.id])).rows;
      out.push({ ...o, applications: apps, snapshots, changes, risks, ownership });
    }
    const notifications = (await tx.query("select kind, title, body, link, read_at, created_at from notifications where user_id = $1", [user.id])).rows;
    return { organizations: out, notifications };
  });
  const body = JSON.stringify({ generator: "NEXAVRYN account export", generatedAt: new Date().toISOString(), profile, ...data }, null, 2);
  return attachment(`nexavryn-account-export-${new Date().toISOString().slice(0, 10)}.json`, body, "application/json");
}
