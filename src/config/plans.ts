// Plan definitions: the single source of truth for pricing and entitlements.
// Prices are launch hypotheses and can be changed here. Stripe price IDs come
// from environment variables so test-mode and live-mode prices stay separate.
//
// Only features that are implemented are listed as selling points. Items in
// `comingSoon` are shown with a clear "planned" label.

export type PlanId = "free" | "founder" | "professional" | "business" | "agency" | "enterprise";

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthlyCents: number | null; // null = custom pricing
  blurb: string;
  limits: {
    applications: number;
    scansPerMonth: number;
    snapshotsRetained: number;
    members: number;
  };
  features: {
    architectureMap: boolean;
    changeIntelligence: boolean;
    contextExports: boolean;
    recoveryPackages: boolean;
    costSimulator: boolean;
    auditLog: boolean;
  };
  highlights: string[];
  comingSoon: string[];
  stripePriceEnv?: string;
  selfServe: boolean;
}

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyCents: 0,
    blurb: "See what NEXAVRYN finds in one application.",
    limits: { applications: 1, scansPerMonth: 5, snapshotsRetained: 3, members: 1 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: false, costSimulator: true, auditLog: false },
    highlights: ["1 application", "5 manual scans per month", "Application blueprint & technology detection", "Architecture map", "Snapshot comparison", "AI context export", "Synthetic demo application"],
    comingSoon: [],
    selfServe: true,
  },
  {
    id: "founder",
    name: "Founder",
    priceMonthlyCents: 1900,
    blurb: "For solo founders running real products.",
    limits: { applications: 3, scansPerMonth: 60, snapshotsRetained: 25, members: 2 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: true, costSimulator: true, auditLog: false },
    highlights: ["3 applications", "60 scans per month", "Change intelligence & risk register", "AI context packages (CLAUDE.md, AGENTS.md, JSON)", "Recovery packages (Markdown, JSON, printable HTML)", "Cost simulator"],
    comingSoon: ["Scheduled scans", "GitHub App connection"],
    stripePriceEnv: "STRIPE_PRICE_FOUNDER",
    selfServe: true,
  },
  {
    id: "professional",
    name: "Professional",
    priceMonthlyCents: 4900,
    blurb: "For small SaaS teams with several products.",
    limits: { applications: 10, scansPerMonth: 300, snapshotsRetained: 100, members: 5 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: true, costSimulator: true, auditLog: true },
    highlights: ["10 applications", "300 scans per month", "Everything in Founder", "Team members with roles", "Audit log"],
    comingSoon: ["Dependency advisories", "API provider change alerts", "Developer handover packages"],
    stripePriceEnv: "STRIPE_PRICE_PROFESSIONAL",
    selfServe: true,
  },
  {
    id: "business",
    name: "Business",
    priceMonthlyCents: 14900,
    blurb: "Organisation-wide visibility.",
    limits: { applications: 25, scansPerMonth: 1000, snapshotsRetained: 250, members: 20 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: true, costSimulator: true, auditLog: true },
    highlights: ["25 applications", "1,000 scans per month", "Up to 20 members", "Everything in Professional"],
    comingSoon: ["Uptime monitoring", "Organisation cost management", "Priority support"],
    stripePriceEnv: "STRIPE_PRICE_BUSINESS",
    selfServe: true,
  },
  {
    id: "agency",
    name: "Agency",
    priceMonthlyCents: 29900,
    blurb: "Manage many client applications.",
    limits: { applications: 75, scansPerMonth: 3000, snapshotsRetained: 500, members: 50 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: true, costSimulator: true, auditLog: true },
    highlights: ["75 applications", "3,000 scans per month", "Up to 50 members", "Everything in Business"],
    comingSoon: ["Client workspaces", "Client reporting", "Advanced handover packages"],
    stripePriceEnv: "STRIPE_PRICE_AGENCY",
    selfServe: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    priceMonthlyCents: null,
    blurb: "Custom limits and contracts.",
    limits: { applications: 1000, scansPerMonth: 100000, snapshotsRetained: 5000, members: 1000 },
    features: { architectureMap: true, changeIntelligence: true, contextExports: true, recoveryPackages: true, costSimulator: true, auditLog: true },
    highlights: ["Custom application limits", "Configurable retention", "Contractual support"],
    comingSoon: ["SSO / SAML", "Enterprise deployment options"],
    selfServe: false,
  },
];

export function getPlan(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}
