import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { brand } from "@/config/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
      <header className="relative z-10 px-6 py-5">
        <Link href="/" aria-label={`${brand.name} home`}><Logo /></Link>
      </header>
      <main id="main" className="relative z-10 flex flex-1 items-start justify-center px-4 pb-16 pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
