"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withSystem } from "@/lib/db";
import { DUMMY_HASH, hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { createSession, destroyAllSessions, destroySession, getSessionUser } from "@/lib/auth/session";
import { consumeToken, issueToken } from "@/lib/auth/tokens";
import { sendEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { email as emailSchema, fieldErrors, loginSchema, password as passwordSchema, registerSchema } from "@/lib/validation";
import { env } from "@/lib/env";
import { brand } from "@/config/brand";

export interface FormState {
  error?: string;
  fields?: Record<string, string>;
  ok?: string;
}

async function ipKey() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}

function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "";
  return /^\/(app|admin|onboarding)(\/[\w\-/?=&.]*)?$/.test(n) ? n : "/app";
}

function slugify(s: string) {
  const base = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "workspace";
  return `${base.length < 2 ? "ws" : base}-${Math.random().toString(36).slice(2, 8)}`;
}

async function sendVerification(userId: string, to: string) {
  const token = await withSystem((tx) => issueToken(tx, userId, "verify_email"));
  const link = `${env.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to,
    subject: `Verify your ${brand.name} email`,
    text: `Welcome to ${brand.name}.\n\nConfirm your email address to start analysing applications:\n${link}\n\nThis link expires in 48 hours. If you did not create an account, ignore this email.`,
  });
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  if (!(await rateLimit(`register:${await ipKey()}`, 5, 3600))) return { error: "Too many sign-up attempts. Try again later." };

  const { name, email, password } = parsed.data;
  const signupsOpen = await withSystem(async (tx) => (await tx.query("select enabled from feature_flags where key = 'signups'")).rows[0]?.enabled ?? true);
  if (!signupsOpen) return { error: "New sign-ups are temporarily closed." };

  const passwordHash = await hashPassword(password);
  const userId = await withSystem(async (tx) => {
    const existing = await tx.query("select id from users where email = $1", [email]);
    if (existing.rows[0]) return null;
    const { rows } = await tx.query("insert into users (email, password_hash, display_name) values ($1,$2,$3) returning id", [email, passwordHash, name]);
    const id = rows[0].id as string;
    const org = await tx.query("insert into organizations (name, slug, is_personal, created_by) values ($1,$2,true,$3) returning id", [`${name.split(" ")[0]}'s workspace`.slice(0, 120), slugify(name), id]);
    await tx.query("insert into organization_members (organization_id, user_id, role) values ($1,$2,'owner')", [org.rows[0].id, id]);
    await tx.query("insert into subscriptions (organization_id, plan_id, status) values ($1,'free','active')", [org.rows[0].id]);
    await audit(tx, { orgId: org.rows[0].id, actorId: id, action: "account.created" });
    return id;
  });
  if (!userId) {
    // Do not reveal whether the address is registered.
    return { ok: "If this address can be registered, check your inbox for a verification link, then sign in." };
  }
  try {
    await sendVerification(userId, email);
  } catch (err) {
    console.error("verification email failed", err instanceof Error ? err.message : err);
  }
  await createSession(userId);
  redirect("/onboarding");
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { email, password } = parsed.data;
  const ip = await ipKey();
  if (!(await rateLimit(`login:ip:${ip}`, 20, 900)) || !(await rateLimit(`login:email:${email}`, 8, 900))) {
    return { error: "Too many sign-in attempts. Wait 15 minutes and try again." };
  }
  const user = await withSystem(async (tx) => (await tx.query("select id, password_hash, suspended_at from users where email = $1", [email])).rows[0]);
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) return { error: "Email or password is incorrect." };
  if (user.suspended_at) return { error: "This account is suspended. Contact support." };
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function resendVerificationAction(): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.emailVerified) return { ok: "Your email is already verified." };
  if (!(await rateLimit(`verify:${user.id}`, 3, 3600))) return { error: "Please wait before requesting another email." };
  try {
    await sendVerification(user.id, user.email);
  } catch (err) {
    console.error("verification email failed", err instanceof Error ? err.message : err);
    return { error: "Email could not be sent right now. Please try again later." };
  }
  return { ok: "Verification email sent." };
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { fields: { email: parsed.error.issues[0].message } };
  if (!(await rateLimit(`reset:${await ipKey()}`, 5, 3600))) return { error: "Too many requests. Try again later." };
  const user = await withSystem(async (tx) => (await tx.query("select id from users where email = $1 and suspended_at is null", [parsed.data])).rows[0]);
  if (user) {
    const token = await withSystem((tx) => issueToken(tx, user.id, "reset_password"));
    const link = `${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    try {
      await sendEmail({ to: parsed.data, subject: `Reset your ${brand.name} password`, text: `Use this link to choose a new password:\n${link}\n\nIt expires in 1 hour. If you did not request this, ignore this email.` });
    } catch (err) {
      console.error("reset email failed", err instanceof Error ? err.message : err);
    }
  }
  return { ok: "If an account exists for that address, a reset link is on its way." };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { fields: { password: parsed.error.issues[0].message } };
  const hash = await hashPassword(parsed.data);
  const userId = await withSystem(async (tx) => {
    const id = await consumeToken(tx, token, "reset_password");
    if (!id) return null;
    await tx.query("update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1", [id, hash]);
    await audit(tx, { orgId: null, actorId: id, action: "account.password_reset" });
    return id;
  });
  if (!userId) return { error: "This reset link is invalid or has expired. Request a new one." };
  await destroyAllSessions(userId);
  await createSession(userId);
  redirect("/app");
}
