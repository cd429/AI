// Grants founder-console access to an existing, registered user.
// Usage: DATABASE_ADMIN_URL=... npm run admin:grant -- you@example.com
import pg from "pg";

const email = process.argv[2];
if (!email || !email.includes("@")) {
  console.error("Usage: npm run admin:grant -- <email of a registered user>");
  process.exit(1);
}
const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
  console.error("DATABASE_ADMIN_URL is not set.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, ssl: /supabase|sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined });
await client.connect();
const r = await client.query("update users set is_platform_admin = true where email = $1 returning id", [email]);
if (!r.rowCount) console.error(`No user registered with ${email}. Register in the app first.`);
else {
  await client.query("insert into audit_logs (organization_id, actor_id, action, target_type, target_id) values (null, null, 'admin.granted_via_cli', 'user', $1)", [r.rows[0].id]);
  console.log(`Granted founder-console access to ${email}.`);
}
await client.end();
process.exit(r.rowCount ? 0 : 1);
