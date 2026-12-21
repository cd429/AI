"use client";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { api } from "@/components/api";

export function SignInForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { username, password } });
      const next = new URLSearchParams(location.search).get("next") ?? "/terminal";
      location.href = next.startsWith("/") && !next.startsWith("//") ? next : "/terminal";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="card stack" onSubmit={submit} aria-describedby={error ? "signin-error" : undefined} style={{ padding: 28 }}>
      <div className="row" style={{ gap: 10 }}>
        <Logo size={32} />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.35rem" }}>Sign in to Nexavryn</h1>
          <p className="meta" style={{ margin: 0 }}>Private workspace. Accounts are created by the owner; there is no sign-up.</p>
        </div>
      </div>
      <label className="field">
        Username
        <input className="input" name="username" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
      </label>
      <label className="field">
        Password
        <input className="input" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <div id="signin-error" className="notice err" role="alert">{error}</div>}
      <button className="btn primary lg" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="meta" style={{ margin: 0 }}>Sessions last 12 hours. After 8 failed attempts the account locks for 15 minutes.</p>
    </form>
  );
}
