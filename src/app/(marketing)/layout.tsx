import { cookies } from "next/headers";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { SESSION_COOKIE } from "@/lib/auth/session";

export default async function MarketingLayout({ children }: LayoutProps<"/">) {
  // Cheap presence check only (no DB hit); protected pages validate the session properly.
  const signedIn = !!(await cookies()).get(SESSION_COOKIE)?.value;
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader signedIn={signedIn} />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
