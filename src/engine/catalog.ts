// Technology catalogue used by the NX Blueprint detectors.
// Each entry maps evidence (npm packages, config files) to a technology.
// Adding support for a technology = adding an entry here (and, if needed, a
// config-file rule in detectors/config.ts). Keep descriptions factual.

import type { FindingCategory } from "./types";

export interface TechnologyDef {
  key: string;
  name: string;
  category: FindingCategory;
  vendor?: string;
  description: string;
  docsUrl?: string;
  packages?: string[];
  packagePrefixes?: string[];
  /** Exact relative paths or basenames that indicate the technology. */
  files?: string[];
  /** Is this an external service the application talks to over the network? */
  externalService?: boolean;
  /** Provider status page or changelog, for API Intelligence (documented only). */
  statusUrl?: string;
}

export const TECHNOLOGIES: TechnologyDef[] = [
  // Frameworks
  { key: "nextjs", name: "Next.js", category: "framework", vendor: "Vercel", description: "React framework with server rendering, routing and API routes.", docsUrl: "https://nextjs.org/docs", packages: ["next"], files: ["next.config.js", "next.config.mjs", "next.config.ts"] },
  { key: "react", name: "React", category: "framework", vendor: "Meta", description: "UI component library.", docsUrl: "https://react.dev", packages: ["react"] },
  { key: "vue", name: "Vue", category: "framework", description: "Progressive UI framework.", docsUrl: "https://vuejs.org", packages: ["vue"] },
  { key: "nuxt", name: "Nuxt", category: "framework", description: "Vue meta-framework.", docsUrl: "https://nuxt.com", packages: ["nuxt"] },
  { key: "svelte", name: "Svelte", category: "framework", description: "Compiled UI framework.", packages: ["svelte"] },
  { key: "sveltekit", name: "SvelteKit", category: "framework", description: "Svelte application framework.", packages: ["@sveltejs/kit"] },
  { key: "remix", name: "Remix / React Router", category: "framework", description: "Full-stack React framework.", packagePrefixes: ["@remix-run/"] },
  { key: "astro", name: "Astro", category: "framework", description: "Content-focused web framework.", packages: ["astro"] },
  { key: "vite", name: "Vite", category: "framework", description: "Front-end build tool and dev server.", packages: ["vite"] },
  { key: "express", name: "Express", category: "framework", description: "Node.js HTTP server framework.", packages: ["express"] },
  { key: "fastify", name: "Fastify", category: "framework", description: "Node.js HTTP server framework.", packages: ["fastify"] },
  { key: "hono", name: "Hono", category: "framework", description: "Lightweight web framework.", packages: ["hono"] },
  { key: "tailwindcss", name: "Tailwind CSS", category: "ui", description: "Utility-first CSS framework.", packages: ["tailwindcss"] },
  { key: "shadcn", name: "shadcn/ui", category: "ui", description: "Copy-in component collection (detected through components.json).", files: ["components.json"] },
  { key: "radix", name: "Radix UI", category: "ui", description: "Accessible UI primitives.", packagePrefixes: ["@radix-ui/"] },
  { key: "zod", name: "Zod", category: "validation", description: "TypeScript schema validation.", packages: ["zod"] },

  // Databases and ORMs
  { key: "supabase", name: "Supabase", category: "database", vendor: "Supabase", description: "Hosted Postgres with auth, storage and APIs.", docsUrl: "https://supabase.com/docs", packages: ["@supabase/supabase-js", "@supabase/ssr", "@supabase/auth-helpers-nextjs"], files: ["supabase/config.toml"], externalService: true, statusUrl: "https://status.supabase.com" },
  { key: "postgres", name: "PostgreSQL client", category: "database", description: "PostgreSQL driver.", packages: ["pg", "postgres", "@neondatabase/serverless", "@vercel/postgres"] },
  { key: "neon", name: "Neon", category: "database", vendor: "Neon", description: "Serverless Postgres.", packages: ["@neondatabase/serverless"], externalService: true },
  { key: "mysql", name: "MySQL client", category: "database", description: "MySQL driver.", packages: ["mysql2", "mysql"] },
  { key: "planetscale", name: "PlanetScale", category: "database", vendor: "PlanetScale", description: "Hosted MySQL/Postgres.", packages: ["@planetscale/database"], externalService: true },
  { key: "mongodb", name: "MongoDB", category: "database", description: "Document database driver.", packages: ["mongodb", "mongoose"] },
  { key: "firebase", name: "Firebase", category: "database", vendor: "Google", description: "Google app platform (Firestore, Auth, Storage).", packages: ["firebase", "firebase-admin"], externalService: true },
  { key: "sqlite", name: "SQLite", category: "database", description: "Embedded SQL database.", packages: ["better-sqlite3", "sqlite3", "@libsql/client"] },
  { key: "prisma", name: "Prisma", category: "orm", description: "TypeScript ORM and migrations.", docsUrl: "https://www.prisma.io/docs", packages: ["prisma", "@prisma/client"], files: ["prisma/schema.prisma"] },
  { key: "drizzle", name: "Drizzle ORM", category: "orm", description: "TypeScript SQL ORM.", docsUrl: "https://orm.drizzle.team", packages: ["drizzle-orm", "drizzle-kit"], files: ["drizzle.config.ts", "drizzle.config.js"] },
  { key: "redis", name: "Redis", category: "cache", description: "In-memory data store client.", packages: ["redis", "ioredis"] },
  { key: "upstash", name: "Upstash", category: "cache", vendor: "Upstash", description: "Serverless Redis and rate limiting.", packages: ["@upstash/redis", "@upstash/ratelimit"], externalService: true },

  // Auth
  { key: "supabase_auth", name: "Supabase Auth", category: "auth", vendor: "Supabase", description: "Authentication via Supabase (inferred from Supabase auth helpers).", packages: ["@supabase/ssr", "@supabase/auth-helpers-nextjs", "@supabase/auth-ui-react"], externalService: true },
  { key: "nextauth", name: "Auth.js / NextAuth", category: "auth", description: "Authentication library for Next.js.", packages: ["next-auth", "@auth/core", "@auth/nextjs"] },
  { key: "clerk", name: "Clerk", category: "auth", vendor: "Clerk", description: "Hosted authentication and user management.", packagePrefixes: ["@clerk/"], externalService: true, statusUrl: "https://status.clerk.com" },
  { key: "better_auth", name: "Better Auth", category: "auth", description: "TypeScript authentication library.", packages: ["better-auth"] },
  { key: "lucia", name: "Lucia", category: "auth", description: "Session authentication library.", packages: ["lucia"] },
  { key: "auth0", name: "Auth0", category: "auth", vendor: "Okta", description: "Hosted identity platform.", packagePrefixes: ["@auth0/"], externalService: true },

  // Payments
  { key: "stripe", name: "Stripe", category: "payments", vendor: "Stripe", description: "Payments and subscription billing.", docsUrl: "https://docs.stripe.com", packages: ["stripe", "@stripe/stripe-js", "@stripe/react-stripe-js"], externalService: true, statusUrl: "https://status.stripe.com" },
  { key: "lemonsqueezy", name: "Lemon Squeezy", category: "payments", description: "Merchant of record payments.", packagePrefixes: ["@lemonsqueezy/"], externalService: true },
  { key: "paddle", name: "Paddle", category: "payments", description: "Merchant of record payments.", packagePrefixes: ["@paddle/"], externalService: true },

  // Email
  { key: "resend", name: "Resend", category: "email", vendor: "Resend", description: "Transactional email API.", docsUrl: "https://resend.com/docs", packages: ["resend"], externalService: true },
  { key: "react_email", name: "React Email", category: "email", description: "Email templates written in React.", packagePrefixes: ["@react-email/"], packages: ["react-email"] },
  { key: "sendgrid", name: "SendGrid", category: "email", vendor: "Twilio", description: "Email delivery API.", packages: ["@sendgrid/mail"], externalService: true },
  { key: "postmark", name: "Postmark", category: "email", description: "Transactional email API.", packages: ["postmark"], externalService: true },
  { key: "nodemailer", name: "Nodemailer", category: "email", description: "SMTP email client.", packages: ["nodemailer"] },

  // AI providers
  { key: "openai", name: "OpenAI API", category: "ai_provider", vendor: "OpenAI", description: "OpenAI model API client.", docsUrl: "https://platform.openai.com/docs", packages: ["openai", "@ai-sdk/openai"], externalService: true, statusUrl: "https://status.openai.com" },
  { key: "anthropic", name: "Anthropic API", category: "ai_provider", vendor: "Anthropic", description: "Anthropic Claude API client.", docsUrl: "https://docs.anthropic.com", packages: ["@anthropic-ai/sdk", "@ai-sdk/anthropic"], externalService: true, statusUrl: "https://status.anthropic.com" },
  { key: "google_ai", name: "Google AI (Gemini)", category: "ai_provider", vendor: "Google", description: "Google Gemini API client.", packages: ["@google/genai", "@google/generative-ai", "@ai-sdk/google"], externalService: true },
  { key: "openrouter", name: "OpenRouter", category: "ai_provider", vendor: "OpenRouter", description: "Multi-provider model gateway.", packages: ["@openrouter/ai-sdk-provider", "@openrouter/sdk"], externalService: true },
  { key: "vercel_ai_sdk", name: "Vercel AI SDK", category: "ai_provider", vendor: "Vercel", description: "Provider-agnostic AI toolkit (the providers it calls are listed separately).", packages: ["ai"] },
  { key: "langchain", name: "LangChain", category: "ai_provider", description: "LLM application framework.", packagePrefixes: ["@langchain/"], packages: ["langchain"] },

  // Storage
  { key: "aws_s3", name: "Amazon S3", category: "storage", vendor: "AWS", description: "Object storage client.", packages: ["@aws-sdk/client-s3", "aws-sdk"], externalService: true },
  { key: "vercel_blob", name: "Vercel Blob", category: "storage", vendor: "Vercel", description: "Object storage.", packages: ["@vercel/blob"], externalService: true },
  { key: "uploadthing", name: "UploadThing", category: "storage", description: "File upload service.", packages: ["uploadthing", "@uploadthing/react"], externalService: true },
  { key: "cloudinary", name: "Cloudinary", category: "storage", description: "Media storage and transformation.", packages: ["cloudinary", "next-cloudinary"], externalService: true },

  // Analytics & monitoring
  { key: "vercel_analytics", name: "Vercel Analytics", category: "analytics", vendor: "Vercel", description: "Web analytics.", packages: ["@vercel/analytics", "@vercel/speed-insights"], externalService: true },
  { key: "posthog", name: "PostHog", category: "analytics", description: "Product analytics.", packages: ["posthog-js", "posthog-node"], externalService: true },
  { key: "google_analytics", name: "Google Analytics", category: "analytics", vendor: "Google", description: "Web analytics.", packages: ["@next/third-parties", "react-ga4"], externalService: true },
  { key: "sentry", name: "Sentry", category: "monitoring", vendor: "Sentry", description: "Error and performance monitoring.", packagePrefixes: ["@sentry/"], files: ["sentry.client.config.ts", "sentry.server.config.ts"], externalService: true },
  { key: "logtail", name: "Better Stack Logs", category: "monitoring", description: "Log management.", packagePrefixes: ["@logtail/"], externalService: true },

  // Background jobs
  { key: "inngest", name: "Inngest", category: "background_jobs", description: "Durable background functions.", packages: ["inngest"], externalService: true },
  { key: "trigger_dev", name: "Trigger.dev", category: "background_jobs", description: "Background jobs platform.", packagePrefixes: ["@trigger.dev/"], externalService: true },
  { key: "bullmq", name: "BullMQ", category: "background_jobs", description: "Redis-backed job queue.", packages: ["bullmq", "bull"] },
  { key: "qstash", name: "Upstash QStash", category: "background_jobs", vendor: "Upstash", description: "HTTP message queue and scheduler.", packages: ["@upstash/qstash"], externalService: true },
  { key: "vercel_cron", name: "Vercel Cron Jobs", category: "background_jobs", vendor: "Vercel", description: "Scheduled invocations declared in vercel.json." },

  // External APIs
  { key: "twilio", name: "Twilio", category: "external_api", description: "SMS and voice API.", packages: ["twilio"], externalService: true },
  { key: "github_api", name: "GitHub API", category: "external_api", vendor: "GitHub", description: "GitHub REST/GraphQL client.", packages: ["@octokit/rest", "octokit", "@octokit/app"], externalService: true },
  { key: "slack_api", name: "Slack API", category: "external_api", description: "Slack client.", packagePrefixes: ["@slack/"], externalService: true },
  { key: "google_maps", name: "Google Maps", category: "external_api", vendor: "Google", description: "Maps APIs.", packages: ["@googlemaps/js-api-loader", "@react-google-maps/api"], externalService: true },
  { key: "mapbox", name: "Mapbox", category: "external_api", description: "Maps APIs.", packages: ["mapbox-gl"], externalService: true },

  // Testing
  { key: "vitest", name: "Vitest", category: "testing", description: "Unit test runner.", packages: ["vitest"] },
  { key: "jest", name: "Jest", category: "testing", description: "Unit test runner.", packages: ["jest"] },
  { key: "playwright", name: "Playwright", category: "testing", description: "End-to-end browser testing.", packages: ["@playwright/test", "playwright"], files: ["playwright.config.ts"] },
  { key: "cypress", name: "Cypress", category: "testing", description: "End-to-end testing.", packages: ["cypress"] },
  { key: "testing_library", name: "Testing Library", category: "testing", description: "Component testing utilities.", packagePrefixes: ["@testing-library/"] },
];

export const TECH_BY_KEY = new Map(TECHNOLOGIES.map((t) => [t.key, t]));

export function technologiesForPackage(name: string): TechnologyDef[] {
  return TECHNOLOGIES.filter(
    (t) => t.packages?.includes(name) || t.packagePrefixes?.some((p) => name.startsWith(p)),
  );
}

/** Categories considered authentication- or billing-sensitive by NX Delta and NX Risk. */
export const AUTH_CATEGORIES = new Set(["auth"]);
export const BILLING_CATEGORIES = new Set(["payments"]);
