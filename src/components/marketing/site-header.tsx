import Link from "next/link";
import { Menu } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { brand } from "@/config/brand";

export const MARKETING_NAV = [
  { href: "/product", label: "Product" },
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/demo", label: "Live Demo" },
  { href: "/docs", label: "Docs" },
  { href: "/security", label: "Security" },
];

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label={`${brand.name} home`}><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 text-sm lg:flex">
          {MARKETING_NAV.map((n) => <Link key={n.href} href={n.href} className="rounded-md px-3 py-1.5 text-fg-2 transition-colors hover:text-fg">{n.label}</Link>)}
        </nav>
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          {signedIn ? (
            <Link href="/app" className={buttonVariants({ size: "sm" })}>Open Command Center</Link>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>Log in</Link>
              <Link href="/register" className={buttonVariants({ size: "sm" })}>Analyze Your Application</Link>
            </>
          )}
        </div>
        <details className="group relative ml-auto sm:ml-0 lg:hidden">
          <summary className="flex size-9 cursor-pointer list-none items-center justify-center rounded-md border border-border text-fg-2 [&::-webkit-details-marker]:hidden" aria-label="Open menu"><Menu className="size-4" /></summary>
          <div className="absolute right-0 top-11 w-60 rounded-lg border border-border bg-surface p-2 shadow-xl">
            {MARKETING_NAV.map((n) => <Link key={n.href} href={n.href} className="block rounded px-3 py-2 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg">{n.label}</Link>)}
            <div className="my-2 border-t border-border" />
            {signedIn ? <Link href="/app" className="block rounded px-3 py-2 text-sm text-accent">Open Command Center</Link> : (
              <>
                <Link href="/login" className="block rounded px-3 py-2 text-sm text-fg-2 hover:text-fg">Log in</Link>
                <Link href="/register" className="block rounded px-3 py-2 text-sm text-accent">Analyze Your Application</Link>
              </>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}
