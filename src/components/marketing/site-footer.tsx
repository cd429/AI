import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { brand } from "@/config/brand";

const COLUMNS = [
  { title: "Product", links: [["/product", "Product"], ["/features", "Features"], ["/pricing", "Pricing"], ["/demo", "Live Demo"], ["/integrations", "Integrations"], ["/changelog", "Changelog"], ["/roadmap", "Roadmap"]] },
  { title: "Resources", links: [["/docs", "Documentation"], ["/blog", "Blog"], ["/security", "Security"], ["/legal/responsible-disclosure", "Responsible disclosure"]] },
  { title: "Company", links: [["/about", "About"], ["/contact", "Contact"]] },
  { title: "Legal (drafts)", links: [["/legal/privacy", "Privacy"], ["/legal/terms", "Terms"], ["/legal/acceptable-use", "Acceptable use"], ["/legal/data-retention", "Data retention"], ["/legal/subprocessors", "Subprocessors"], ["/legal/security-overview", "Security overview"]] },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-bg-2">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm text-fg-2">{brand.secondaryTagline}</p>
          <p className="max-w-xs text-xs text-fg-3">{brand.mission}</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fg-3">{c.title}</h2>
            <ul className="space-y-2 text-sm">{c.links.map(([href, label]) => <li key={href}><Link href={href} className="text-fg-2 hover:text-fg">{label}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-fg-3 sm:px-6">
          <span>© {new Date().getFullYear()} {brand.name}. Pre-launch prototype.</span>
          <span>Legal pages are drafts pending review by qualified counsel.</span>
        </div>
      </div>
    </footer>
  );
}
