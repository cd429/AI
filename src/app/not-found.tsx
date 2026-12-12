import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="font-mono text-sm text-accent">404</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="max-w-md text-sm text-fg-2">The page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <div className="mt-2 flex gap-2"><Link href="/" className={buttonVariants({ variant: "secondary" })}>Home</Link><Link href="/app" className={buttonVariants()}>Command Center</Link></div>
    </main>
  );
}
