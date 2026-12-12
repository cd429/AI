import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FolderUp, PlayCircle, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { Logo } from "@/components/brand/logo";
import { Card, CardBody } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { loadDemoAction } from "@/app/(app)/app/applications/actions";

export const metadata: Metadata = { title: "Welcome", robots: { index: false } };

export default async function OnboardingPage() {
  const user = await requireUser();
  const hasOrg = await withUser(user.id, async (tx) => (await tx.query("select 1 from organization_members where user_id = $1 limit 1", [user.id])).rowCount);
  if (!hasOrg) redirect("/login");
  return (
    <div className="relative min-h-screen">
      <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
      <main id="main" className="relative mx-auto max-w-3xl px-4 py-12">
        <Logo />
        <h1 className="mt-10 text-3xl font-semibold tracking-tight">Welcome{user.displayName ? `, ${user.displayName}` : ""}.</h1>
        <p className="mt-2 text-fg-2">Let&apos;s map your first application. NEXAVRYN analyses a ZIP of your repository with deterministic rules. It never runs your code, and source files are not stored after analysis.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Card>
            <CardBody className="flex h-full flex-col gap-3">
              <FolderUp className="size-6 text-accent" aria-hidden />
              <h2 className="font-semibold">Analyze your application</h2>
              <p className="flex-1 text-sm text-fg-2">Create an application, then upload a ZIP of its repository (up to 4 MB) to generate the blueprint, architecture map and risk register.</p>
              <Link href="/app/applications/new" className={buttonVariants()}>Create application<ArrowRight /></Link>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="flex h-full flex-col gap-3">
              <PlayCircle className="size-6 text-cyan" aria-hidden />
              <h2 className="font-semibold">Explore the SHIFTZULU demo</h2>
              <p className="flex-1 text-sm text-fg-2">Load a fictional SaaS with two synthetic snapshots, analysed by the real engine. It is clearly labelled and does not count toward your plan.</p>
              <form action={loadDemoAction}><button className={buttonVariants({ variant: "secondary", className: "w-full" })}>Load demo application</button></form>
            </CardBody>
          </Card>
        </div>
        <p className="mt-6 flex items-start gap-2 text-xs text-fg-3"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />Real .env files, private keys and credential files are skipped without being read. Secret-looking values in other files are redacted before anything is stored.</p>
        <Link href="/app" className="mt-8 inline-block text-sm text-fg-2 hover:text-fg">Skip to the Command Center →</Link>
      </main>
    </div>
  );
}
