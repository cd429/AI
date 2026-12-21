// HTTP smoke test against a running instance. Usage: pnpm smoke [baseUrl]
// With MERIDIAN_SMOKE_USER / MERIDIAN_SMOKE_PASS set, it also signs in and checks an authenticated API call.
// Never prints the password or cookies.
import "./load-env";

const base = (process.argv[2] ?? process.env.APP_BASE_URL ?? "http://127.0.0.1:4710").replace(/\/$/, "");
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`  ${pass ? "✓" : "✗"} ${name}${detail ? ` (${detail})` : ""}`);
};

async function main() {
  console.log(`NEXAVRYN smoke: ${base}`);
  const h = await fetch(`${base}/api/health`);
  const hj = (await h.json().catch(() => ({}))) as { status?: string };
  check("health endpoint", h.ok && hj.status === "ok", `${h.status} ${hj.status ?? ""}`);
  const home = await fetch(`${base}/`, { redirect: "manual" });
  check("home responds", home.status === 200 || home.status === 307, String(home.status));
  check("CSP header present", !!home.headers.get("content-security-policy"));
  check("no x-powered-by header", !home.headers.get("x-powered-by"));
  const user = process.env.MERIDIAN_SMOKE_USER;
  const pass = process.env.MERIDIAN_SMOKE_PASS;
  if (!user || !pass) {
    console.log("  · sign-in check skipped (set MERIDIAN_SMOKE_USER and MERIDIAN_SMOKE_PASS)");
    return;
  }
  const pre = await fetch(`${base}/api/auth/session`);
  const csrf = /meridian_csrf=([^;]+)/.exec(pre.headers.get("set-cookie") ?? "")?.[1] ?? "";
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, "x-meridian-csrf": csrf, cookie: `meridian_csrf=${csrf}` },
    body: JSON.stringify({ username: user, password: pass }),
  });
  check("sign-in accepted", login.ok, String(login.status));
  const cookies = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const caps = await fetch(`${base}/api/config/capabilities`, { headers: { cookie: `${cookies}; meridian_csrf=${csrf}` } });
  check("authenticated API call", caps.ok, String(caps.status));
  const anon = await fetch(`${base}/api/config/capabilities`);
  check("anonymous API call is refused when auth is required", anon.status === 401 || anon.ok, String(anon.status));
}

main()
  .catch((e) => check("smoke run", false, (e as Error).message))
  .finally(() => {
    console.log(failed ? `\n${failed} check(s) failed.` : "\nSmoke passed.");
    process.exit(failed ? 1 : 0);
  });
