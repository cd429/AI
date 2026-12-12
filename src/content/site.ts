// Marketing content. Only describes what is implemented; planned items are labelled as such.

export const MODULES = [
  { id: "blueprint", name: "Blueprint", short: "Know what your app is built with", body: "Upload a ZIP of your repository. NEXAVRYN detects frameworks, databases, auth, payments, AI providers, hosting, environment variables, routes and database tables, and shows the file and line behind every finding." },
  { id: "graph", name: "Architecture map", short: "See how the pieces connect", body: "An interactive map of your frontend, backend and every external service. Solid lines are backed by code evidence; dashed lines are clearly marked as inferred. Export as PNG or SVG." },
  { id: "delta", name: "Change intelligence", short: "Spot what changed between versions", body: "Compare two snapshots and get a plain list of what changed: new services, removed tables, new secrets to configure, major dependency upgrades, deployment changes. Each change has a severity from a documented rule table." },
  { id: "risk", name: "Risk register", short: "Find the gaps before they bite", body: "Evidence-based checks for undocumented environment variables, missing backups and recovery notes, services with no owner, and sensitive files in the repository. Accept, dismiss or resolve each one with a reason." },
  { id: "context", name: "AI context packages", short: "Give your AI tools the full picture", body: "Generate CLAUDE.md, AGENTS.md, Markdown or JSON that tells an AI coding assistant how your app is built, what changed recently and which rules to follow. Built from the analysis, never from raw source." },
  { id: "continuity", name: "Recovery packages", short: "Be ready if something goes wrong", body: "A handover and recovery document covering services, owners, deployment, database and nine recovery scenarios. It shows clearly what is documented, what is confirmed and what is missing." },
  { id: "cost", name: "Cost planner", short: "Understand your unit economics", body: "Model how AI usage, hosting, database and payment fees scale from 100 to 100,000 customers. Every formula is shown. Estimates only, based on your own assumptions." },
] as const;

export const PRINCIPLES = [
  { title: "Your code is never run", body: "Analysis is static and deterministic. Uploaded code is never executed, built or installed." },
  { title: "Secrets stay out", body: "Real .env files, private keys and credential files are skipped without being read. Secret-looking values elsewhere are redacted before anything is stored." },
  { title: "Raw source is not kept", body: "Only the structured analysis (the blueprint) is stored. The uploaded archive is discarded after analysis." },
  { title: "No AI required", body: "The core product works without sending your code to any AI provider. Findings come from documented rules, not guesses." },
];

export const INTEGRATIONS = [
  { group: "Available now", items: [
    { name: "ZIP upload", body: "Upload a repository archive up to 4 MB. Works with any Git host." },
    { name: "CLAUDE.md / AGENTS.md export", body: "Context packages for AI coding assistants." },
    { name: "Markdown, JSON and HTML exports", body: "Blueprints, change reports and recovery packages." },
    { name: "Stripe billing", body: "Subscriptions via Stripe Checkout (test mode in this prototype)." },
  ] },
  { group: "Detected in your code", items: [
    { name: "Frameworks", body: "Next.js, React, Vue, Svelte, Express, and more." },
    { name: "Data", body: "Postgres, Supabase, Prisma, Drizzle, MongoDB, Redis, Firebase." },
    { name: "Services", body: "Stripe, Clerk, Auth0, Resend, SendGrid, OpenAI, Anthropic, Sentry, PostHog." },
    { name: "Hosting & CI", body: "Vercel, Netlify, Fly.io, Render, Railway, Cloudflare, Docker, GitHub Actions." },
  ] },
  { group: "Planned", items: [
    { name: "GitHub App", body: "Connect repositories directly and scan on every push." },
    { name: "Scheduled scans", body: "Automatic snapshots on a schedule." },
    { name: "Uptime checks", body: "Monitor production URLs." },
    { name: "Slack and email alerts", body: "Get notified about important changes." },
  ] },
];

export const CHANGELOG = [
  { date: "2026-12-12", version: "0.1.0", title: "Prototype", items: [
    "Blueprint, architecture map, change intelligence and risk register",
    "AI context packages (CLAUDE.md, AGENTS.md, Markdown, JSON) and recovery packages (Markdown, JSON, printable HTML)",
    "Cost planner with growth scenarios",
    "Workspaces, team roles, audit log and Stripe test-mode billing",
    "Public live demo using the synthetic SHIFTZULU application",
  ] },
];

export const ROADMAP = [
  { stage: "Now", items: ["Private beta with founders", "GitHub App connection", "Scheduled scans"] },
  { stage: "Next", items: ["Dependency advisories", "Uptime monitoring with SSRF-safe checks", "Email and Slack alerts", "Developer handover packages"] },
  { stage: "Later", items: ["Organisation cost tracking from provider APIs", "Agency client workspaces and reporting", "SSO / SAML", "Optional AI-written summaries (opt-in, never default)"] },
];

export const FAQ = [
  { q: "Do you store my source code?", a: "No. The ZIP is analysed in memory and discarded. Only the structured blueprint (names of technologies, files, routes, tables and environment variable names) is stored, with secret-looking values redacted." },
  { q: "Do you run my code?", a: "Never. NEXAVRYN reads files as text. It does not install dependencies, build or execute anything." },
  { q: "Is this a security scanner?", a: "No. The risk register covers operational gaps such as missing documentation, owners and backups. It is not a penetration test or vulnerability scan and does not certify anything." },
  { q: "Does it use AI?", a: "Not by default. All findings come from deterministic, documented rules. That keeps results explainable and keeps your code away from third-party AI providers." },
  { q: "What do I need to get started?", a: "A ZIP of your repository. Most founders download it from GitHub with Code → Download ZIP." },
];
