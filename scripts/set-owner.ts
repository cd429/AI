/**
 * Set the owner's sign-in. There is no sign-up path in the app; this script is the only way to create credentials.
 * Usage: OWNER_USERNAME=connor OWNER_PASSWORD='...' pnpm tsx scripts/set-owner.ts
 * The password is read from the environment only and is never printed or logged.
 */
import "./load-env";
import { q, closePool } from "@/lib/db";
import { hashPassword, validatePasswordPolicy } from "@/lib/auth";
import { ensureBase } from "@/modules/demo/seed";
import { OWNER_ID } from "@/modules/workspace/constants";

async function main() {
  const username = (process.env.OWNER_USERNAME ?? "").trim();
  const password = process.env.OWNER_PASSWORD ?? "";
  if (!/^[a-z0-9._-]{3,40}$/i.test(username)) throw new Error("OWNER_USERNAME must be 3-40 letters, digits, dot, dash or underscore.");
  const problem = validatePasswordPolicy(password);
  if (problem) throw new Error(problem);
  await ensureBase();
  await q(`UPDATE users SET username = $2, password_hash = $3, failed_logins = 0, locked_until = NULL WHERE id = $1`, [OWNER_ID, username, await hashPassword(password)]);
  await q(`DELETE FROM sessions WHERE user_id = $1`, [OWNER_ID]);
  console.log(`Owner sign-in set for username "${username}". Existing sessions were signed out.`);
}
main().then(closePool, async (e) => { console.error(`set-owner failed: ${(e as Error).message}`); await closePool(); process.exit(1); });
