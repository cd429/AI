import type { Metadata } from "next";
import { Check } from "lucide-react";
import { PageIntro } from "@/components/marketing/prose";

export const metadata: Metadata = { title: "Features", description: "Every feature in NEXAVRYN, and what is still planned." };

const GROUPS = [
  { title: "Analysis", items: ["Safe ZIP import with protection against zip bombs, path traversal and symlinks", "Detection of frameworks, languages, databases, auth, payments, email, AI providers, hosting and CI", "Environment variable inventory (names only, never values)", "Database tables from SQL migrations, Prisma and Drizzle", "API routes, pages and server actions", "Evidence (file and line) for every finding, with confirmed / inferred labels"] },
  { title: "Over time", items: ["Versioned snapshots of every import", "Comparison between any two snapshots", "Severity from a documented rule table", "Review workflow: acknowledge, review and add notes", "Risk register with accept, dismiss and resolve, each with a reason"] },
  { title: "Outputs", items: ["Interactive architecture map with PNG / SVG export", "CLAUDE.md, AGENTS.md, Markdown and JSON context packages", "Recovery package in Markdown, JSON and printable HTML", "Change reports in Markdown and JSON", "Cost planner with growth scenarios and visible formulas"] },
  { title: "Teams", items: ["Personal workspace plus team organizations", "Roles: owner, admin, developer, analyst, viewer", "Invitations by email", "Audit log", "Personal data export and account deletion"] },
];

export default function FeaturesPage() {
  return (
    <>
      <PageIntro eyebrow="Features" title="What NEXAVRYN does today">Everything below is built and working in the current prototype. Planned items are listed separately on the roadmap.</PageIntro>
      <div className="mx-auto grid max-w-5xl gap-5 px-4 pb-20 sm:px-6 md:grid-cols-2">
        {GROUPS.map((g) => (
          <div key={g.title} className="rounded-2xl border border-border bg-surface p-7 shadow-[var(--shadow)]">
            <h2 className="font-semibold">{g.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-fg-2">{g.items.map((i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{i}</li>)}</ul>
          </div>
        ))}
      </div>
    </>
  );
}
