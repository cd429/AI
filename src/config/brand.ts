// Central brand configuration. Change the product name, taglines, domain or
// contact addresses here; components read from this file.
export const brand = {
  name: "NEXAVRYN",
  category: "Software Operations Intelligence",
  tagline: "AI builds it. We keep you in control.",
  secondaryTagline: "The independent control plane for modern software businesses.",
  mission: "Make software ownership, operational continuity and infrastructure intelligence accessible to every founder.",
  description:
    "Understand, monitor, maintain and recover every software application you build with AI. NEXAVRYN maps your stack, tracks every change, flags operational risk and keeps your AI coding context and recovery plan current.",
  domain: process.env.NEXT_PUBLIC_APP_DOMAIN ?? "nexavryn.com",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@nexavryn.com",
  securityEmail: process.env.NEXT_PUBLIC_SECURITY_EMAIL ?? "security@nexavryn.com",
} as const;
