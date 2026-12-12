import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSessionUser()) redirect("/app");
  const { next } = await searchParams;
  return (
    <div>
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="mb-6 mt-1 text-sm text-fg-2">Welcome back. Your applications are waiting.</p>
      <LoginForm next={typeof next === "string" ? next : undefined} />
    </div>
  );
}
