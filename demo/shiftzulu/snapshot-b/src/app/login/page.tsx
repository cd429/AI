"use client";
import { browserClient } from "@/lib/supabase";

export default function Login() {
  const supabase = browserClient();
  return <button onClick={() => supabase.auth.signInWithOtp({ email: "demo@example.com" })}>Sign in</button>;
}
