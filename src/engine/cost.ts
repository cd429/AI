// NX Cost: transparent SaaS unit-economics simulator.
// All money values are in cents (integers) to avoid floating point drift in
// totals; per-unit inputs are entered in dollars by the user and converted.
// Every output is an estimate derived from user-provided assumptions.

export interface CostAssumptions {
  payingCustomers: number;
  freeCustomers: number;
  priceMonthly: number; // $ per paying customer per month
  requestsPerCustomer: number; // AI requests per active customer per month
  aiCostPerRequest: number; // $ per request
  freeUsageShare: number; // 0..1: free users' usage relative to paying users
  databaseFixed: number; // $ / month
  databasePerCustomer: number; // $ per customer (paying + free) per month
  hostingFixed: number; // $ / month
  hostingPerCustomer: number; // $ per customer per month
  emailPerCustomer: number; // $ per customer per month
  storagePerCustomer: number; // $ per customer per month
  paymentPercent: number; // e.g. 2.9 (% of revenue)
  paymentFixed: number; // $ per paid transaction (per paying customer per month)
  marketing: number; // $ / month
  payroll: number; // $ / month
  otherFixed: number; // $ / month
}

export const DEFAULT_ASSUMPTIONS: CostAssumptions = {
  payingCustomers: 100,
  freeCustomers: 400,
  priceMonthly: 19,
  requestsPerCustomer: 200,
  aiCostPerRequest: 0.002,
  freeUsageShare: 0.2,
  databaseFixed: 25,
  databasePerCustomer: 0.01,
  hostingFixed: 20,
  hostingPerCustomer: 0.02,
  emailPerCustomer: 0.005,
  storagePerCustomer: 0.01,
  paymentPercent: 2.9,
  paymentFixed: 0.3,
  marketing: 0,
  payroll: 0,
  otherFixed: 0,
};

const c = (dollars: number) => Math.round(dollars * 100);

export interface CostResult {
  mrrCents: number;
  arrCents: number;
  variableCents: {
    ai: number;
    database: number;
    hosting: number;
    email: number;
    storage: number;
    payment: number;
  };
  fixedCents: { database: number; hosting: number; marketing: number; payroll: number; other: number };
  totalVariableCents: number;
  totalFixedCents: number;
  totalExpensesCents: number;
  contributionCents: number;
  contributionMarginPct: number | null;
  operatingProfitCents: number;
  costPerPayingCustomerCents: number | null;
  breakEvenCustomers: number | null;
}

export function simulate(a: CostAssumptions): CostResult {
  const paying = Math.max(0, Math.floor(a.payingCustomers));
  const free = Math.max(0, Math.floor(a.freeCustomers));
  const all = paying + free;
  const mrr = c(paying * a.priceMonthly);
  const aiRequests = a.requestsPerCustomer * (paying + free * a.freeUsageShare);
  const variable = {
    ai: c(aiRequests * a.aiCostPerRequest),
    database: c(all * a.databasePerCustomer),
    hosting: c(all * a.hostingPerCustomer),
    email: c(all * a.emailPerCustomer),
    storage: c(all * a.storagePerCustomer),
    payment: Math.round(mrr * (a.paymentPercent / 100)) + c(paying * a.paymentFixed),
  };
  const fixed = { database: c(a.databaseFixed), hosting: c(a.hostingFixed), marketing: c(a.marketing), payroll: c(a.payroll), other: c(a.otherFixed) };
  const totalVariable = Object.values(variable).reduce((s, v) => s + v, 0);
  const totalFixed = Object.values(fixed).reduce((s, v) => s + v, 0);
  const contribution = mrr - totalVariable;
  const profit = contribution - totalFixed;

  // Contribution per additional paying customer (including the share of free users that comes with them).
  const freePerPaying = paying > 0 ? free / paying : 0;
  const perPayingRevenue = a.priceMonthly;
  const perPayingVariable =
    a.requestsPerCustomer * a.aiCostPerRequest * (1 + freePerPaying * a.freeUsageShare) +
    (1 + freePerPaying) * (a.databasePerCustomer + a.hostingPerCustomer + a.emailPerCustomer + a.storagePerCustomer) +
    a.priceMonthly * (a.paymentPercent / 100) +
    a.paymentFixed;
  const unitContribution = perPayingRevenue - perPayingVariable;
  const breakEven = unitContribution > 0 ? Math.ceil(totalFixed / 100 / unitContribution) : null;

  return {
    mrrCents: mrr,
    arrCents: mrr * 12,
    variableCents: variable,
    fixedCents: fixed,
    totalVariableCents: totalVariable,
    totalFixedCents: totalFixed,
    totalExpensesCents: totalVariable + totalFixed,
    contributionCents: contribution,
    contributionMarginPct: mrr > 0 ? (contribution / mrr) * 100 : null,
    operatingProfitCents: profit,
    costPerPayingCustomerCents: paying > 0 ? Math.round((totalVariable + totalFixed) / paying) : null,
    breakEvenCustomers: breakEven,
  };
}

/** Run the same assumptions at different paying-customer volumes, keeping the free:paying ratio. */
export function scenarios(a: CostAssumptions, volumes: number[] = [100, 1_000, 10_000, 100_000]) {
  const ratio = a.payingCustomers > 0 ? a.freeCustomers / a.payingCustomers : 0;
  return volumes.map((v) => ({ customers: v, result: simulate({ ...a, payingCustomers: v, freeCustomers: Math.round(v * ratio) }) }));
}

export const FORMULAS = [
  "MRR = paying customers × monthly price",
  "ARR = MRR × 12",
  "AI cost = requests per customer × (paying + free × free-usage share) × cost per request",
  "Per-customer infrastructure = (paying + free) × (database + hosting + email + storage per customer)",
  "Payment fees = MRR × payment % + paying customers × fixed fee",
  "Contribution = MRR − variable costs; margin = contribution ÷ MRR",
  "Operating profit = contribution − fixed costs (database, hosting, marketing, payroll, other)",
  "Break-even paying customers = fixed costs ÷ contribution per paying customer (including their share of free users)",
];
