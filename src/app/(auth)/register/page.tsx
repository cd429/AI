import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getSessionUser()) redirect("/app");
  return (
    <div>
      <h1 className="text-xl font-semibold">Analyze your application</h1>
      <p className="mb-6 mt-1 text-sm text-fg-2">Free plan: one application, no credit card. Your source code is never sent to an AI provider.</p>
      <RegisterForm />
    </div>
  );
}
