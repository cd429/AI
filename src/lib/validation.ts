import { z } from "zod";

export const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(320);
export const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "Use at most 200 characters.");

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email,
  password,
  accept: z.literal("on", { message: "You must accept the draft terms to continue." }),
});

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(200) });

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^https?:\/\/[^\s]+$/i.test(v), "Enter a full URL starting with https://")
  .nullable();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const applicationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(120),
  description: z.string().trim().max(2000).default(""),
  icon: z.string().trim().max(32).default("box"),
  productionUrl: optionalUrl,
  repositoryUrl: optionalUrl,
  primaryBranch: z.string().trim().min(1).max(120).default("main"),
  environment: z.enum(["production", "staging", "development", "preview"]).default("production"),
  ownerName: optionalText(120),
  deploymentProvider: optionalText(80),
  databaseProvider: optionalText(80),
  contextInstructions: z.string().max(8000).default(""),
});

export const ownershipSchema = z.object({
  serviceKey: z.string().regex(/^[a-z0-9_]{1,100}$/),
  accountOwner: optionalText(200),
  responsiblePerson: optionalText(200),
  dashboardUrl: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^https:\/\/[^\s]+$/i.test(v), "Dashboard URLs must start with https://")
    .nullable(),
  billingResponsibility: optionalText(200),
  renewalDate: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use YYYY-MM-DD")
    .nullable(),
  supportContact: optionalText(200),
  recoveryNotes: optionalText(4000),
  recoveryTestedAt: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use YYYY-MM-DD")
    .nullable(),
});

export const uuid = z.string().uuid();

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
