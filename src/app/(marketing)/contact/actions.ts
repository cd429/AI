"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { withSystem } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(320),
  topic: z.enum(["general", "sales", "support", "security", "privacy"]).default("general"),
  message: z.string().trim().min(10, "Please write at least a sentence.").max(5000),
  website: z.string().max(0).optional(), // honeypot: must stay empty
});

export async function contactAction(_prev: { ok?: string; error?: string }, formData: FormData): Promise<{ ok?: string; error?: string }> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!(await rateLimit(`contact:${ip}`, 5, 3600))) return { error: "Too many messages. Please try again later." };
  const { name, email, topic, message } = parsed.data;
  await withSystem((tx) => tx.query("insert into support_requests (email, name, topic, message) values ($1, $2, $3, $4)", [email, name || null, topic, message]));
  return { ok: "Thanks, your message was received. We'll reply by email." };
}
