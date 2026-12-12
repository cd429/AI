export interface Post { slug: string; title: string; date: string; summary: string; body: string }

export const POSTS: Post[] = [
  { slug: "why-nexavryn", title: "Why we're building NEXAVRYN", date: "2026-12-12", summary: "AI made building software fast. Owning it is still hard.", body: `AI coding assistants let a single founder ship a product that once needed a team. What they don't do is leave behind the shared understanding a team builds up: which services the product depends on, which secrets must exist in production, why a migration was written, and what to do when the hosting account is locked.

That knowledge gap shows up at the worst moments: a failed deploy, a departing contractor, a due-diligence request, or a new AI session that confidently rewrites something it doesn't understand.

NEXAVRYN starts from the repository, because that is the one source of truth every founder has. It produces an evidence-backed blueprint, a map, a change history and a recovery plan, and it keeps them current as the code changes.

We're starting with a deliberately conservative design: deterministic rules instead of AI guesses, no code execution, and no source code retained. If that resonates, [try the demo](/demo).` },
  { slug: "context-files-for-ai-assistants", title: "Keeping CLAUDE.md and AGENTS.md honest", date: "2026-12-12", summary: "Context files work best when they're generated from evidence and kept up to date.", body: `Context files like CLAUDE.md and AGENTS.md give AI coding assistants the background they need: the stack, the commands, the conventions and the things not to touch.

The problem is drift. A context file written in week one rarely mentions the payment provider added in week six.

Our approach:

- **Generate from evidence.** Every statement comes from the repository analysis, with inferred items labelled.
- **Include recent changes.** The assistant should know what moved recently.
- **Include known risks.** If backups are undocumented, the assistant should be careful with migrations.
- **Never include secrets.** Variable names only, never values.

Regenerate the package after each significant change and review it before committing.` },
];

export const getPost = (slug: string) => POSTS.find((p) => p.slug === slug);
