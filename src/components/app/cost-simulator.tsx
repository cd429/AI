"use client";

import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RotateCcw } from "lucide-react";
import { DEFAULT_ASSUMPTIONS, FORMULAS, scenarios, simulate, type CostAssumptions } from "@/engine/cost";
import { money } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Key = keyof CostAssumptions;
const GROUPS: { title: string; fields: { key: Key; label: string; step: number; unit?: string; pct?: boolean }[] }[] = [
  { title: "Customers & pricing", fields: [
    { key: "payingCustomers", label: "Paying customers", step: 1 },
    { key: "freeCustomers", label: "Free customers", step: 1 },
    { key: "priceMonthly", label: "Monthly price", step: 1, unit: "$" },
  ] },
  { title: "AI usage", fields: [
    { key: "requestsPerCustomer", label: "AI requests / customer / month", step: 10 },
    { key: "aiCostPerRequest", label: "AI cost per request", step: 0.0005, unit: "$" },
    { key: "freeUsageShare", label: "Free users' usage vs paying (0–1)", step: 0.05 },
  ] },
  { title: "Infrastructure", fields: [
    { key: "databaseFixed", label: "Database (fixed / month)", step: 5, unit: "$" },
    { key: "databasePerCustomer", label: "Database per customer", step: 0.005, unit: "$" },
    { key: "hostingFixed", label: "Hosting (fixed / month)", step: 5, unit: "$" },
    { key: "hostingPerCustomer", label: "Hosting per customer", step: 0.005, unit: "$" },
    { key: "emailPerCustomer", label: "Email per customer", step: 0.001, unit: "$" },
    { key: "storagePerCustomer", label: "Storage per customer", step: 0.005, unit: "$" },
  ] },
  { title: "Payments & operations", fields: [
    { key: "paymentPercent", label: "Payment processing %", step: 0.1, pct: true },
    { key: "paymentFixed", label: "Payment fixed fee / charge", step: 0.05, unit: "$" },
    { key: "marketing", label: "Marketing / month", step: 100, unit: "$" },
    { key: "payroll", label: "Payroll / month", step: 500, unit: "$" },
    { key: "otherFixed", label: "Other fixed / month", step: 10, unit: "$" },
  ] },
];

const STORAGE_KEY = "nx-cost-assumptions";

export function CostSimulator() {
  const [a, setA] = useState<CostAssumptions>(DEFAULT_ASSUMPTIONS);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
      if (saved) setA({ ...DEFAULT_ASSUMPTIONS, ...JSON.parse(saved) });
    } catch {}
  }, []);
  const update = (k: Key, v: string) => {
    const n = Number(v);
    const next = { ...a, [k]: Number.isFinite(n) && n >= 0 ? (k === "freeUsageShare" ? Math.min(1, n) : n) : 0 };
    setA(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };
  const r = useMemo(() => simulate(a), [a]);
  const scen = useMemo(() => scenarios(a), [a]);
  const breakdown = [
    { name: "AI", value: r.variableCents.ai },
    { name: "Payments", value: r.variableCents.payment },
    { name: "Database", value: r.variableCents.database + r.fixedCents.database },
    { name: "Hosting", value: r.variableCents.hosting + r.fixedCents.hosting },
    { name: "Email", value: r.variableCents.email },
    { name: "Storage", value: r.variableCents.storage },
    { name: "Marketing", value: r.fixedCents.marketing },
    { name: "Payroll", value: r.fixedCents.payroll },
    { name: "Other", value: r.fixedCents.other },
  ].filter((d) => d.value > 0).map((d) => ({ ...d, dollars: d.value / 100 }));

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <form className="space-y-4" onSubmit={(e) => e.preventDefault()} aria-label="Cost assumptions">
        {GROUPS.map((g) => (
          <fieldset key={g.title} className="rounded-lg border border-border bg-surface p-4">
            <legend className="px-1 text-xs font-semibold text-fg-2">{g.title}</legend>
            <div className="space-y-2">
              {g.fields.map((f) => (
                <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-fg-2">{f.label}</span>
                  <span className="flex items-center gap-1">
                    {f.unit && <span className="text-xs text-fg-3">{f.unit}</span>}
                    <input type="number" min={0} step={f.step} value={a[f.key]} onChange={(e) => update(f.key, e.target.value)} className="h-8 w-28 rounded-md border border-border bg-bg px-2 text-right font-mono text-sm tabular-nums focus:border-accent focus:outline-none" />
                    {f.pct && <span className="text-xs text-fg-3">%</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <Button type="button" variant="ghost" size="sm" onClick={() => { setA(DEFAULT_ASSUMPTIONS); try { localStorage.removeItem(STORAGE_KEY); } catch {} }}><RotateCcw />Reset to defaults</Button>
      </form>

      <div className="min-w-0 space-y-4" aria-live="polite">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric label="MRR" value={money(r.mrrCents)} />
          <Metric label="ARR" value={money(r.arrCents, { compact: true })} />
          <Metric label="Monthly expenses" value={money(r.totalExpensesCents)} />
          <Metric label="Operating profit" value={money(r.operatingProfitCents)} tone={r.operatingProfitCents < 0 ? "critical" : "success"} />
          <Metric label="Contribution margin" value={r.contributionMarginPct === null ? "—" : `${r.contributionMarginPct.toFixed(1)}%`} />
          <Metric label="Cost per paying customer" value={r.costPerPayingCustomerCents === null ? "—" : money(r.costPerPayingCustomerCents)} />
          <Metric label="Break-even paying customers" value={r.breakEvenCustomers === null ? "Never at this price" : r.breakEvenCustomers.toLocaleString()} tone={r.breakEvenCustomers === null ? "critical" : undefined} />
          <Metric label="AI share of variable cost" value={r.totalVariableCents ? `${((r.variableCents.ai / r.totalVariableCents) * 100).toFixed(0)}%` : "—"} />
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-2 text-sm font-semibold">Monthly cost breakdown</h2>
          {breakdown.length === 0 ? <p className="py-8 text-center text-xs text-fg-3">No costs entered.</p> : (
            <div style={{ height: 240 }} role="img" aria-label={breakdown.map((d) => `${d.name} ${money(d.value)}`).join(", ")}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdown} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--text-3)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-3)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `$${Number(v).toLocaleString()}`} />
                  <Tooltip formatter={(v) => `$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }} cursor={{ fill: "var(--surface-2)" }} />
                  <Bar isAnimationActive={false} dataKey="dollars" name="Monthly cost" fill="var(--accent)" radius={[3, 3, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Growth scenarios <span className="font-normal text-fg-3">(same assumptions and free-to-paying ratio)</span></h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-fg-3"><tr><th className="px-4 py-2 font-medium">Paying customers</th><th className="px-4 py-2 font-medium">MRR</th><th className="px-4 py-2 font-medium">Variable</th><th className="px-4 py-2 font-medium">Fixed</th><th className="px-4 py-2 font-medium">Profit</th><th className="px-4 py-2 font-medium">Margin</th></tr></thead>
            <tbody className="divide-y divide-border font-mono tabular-nums">
              {scen.map((s) => (
                <tr key={s.customers}>
                  <td className="px-4 py-2">{s.customers.toLocaleString()}</td>
                  <td className="px-4 py-2">{money(s.result.mrrCents, { compact: true })}</td>
                  <td className="px-4 py-2">{money(s.result.totalVariableCents, { compact: true })}</td>
                  <td className="px-4 py-2">{money(s.result.totalFixedCents, { compact: true })}</td>
                  <td className={`px-4 py-2 ${s.result.operatingProfitCents < 0 ? "text-critical" : "text-success"}`}>{money(s.result.operatingProfitCents, { compact: true })}</td>
                  <td className="px-4 py-2">{s.result.contributionMarginPct === null ? "—" : `${s.result.contributionMarginPct.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <details className="rounded-lg border border-border bg-surface p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Formulas used</summary>
          <ul className="mt-3 list-disc space-y-1 pl-5 font-mono text-xs text-fg-2">{FORMULAS.map((f) => <li key={f}>{f}</li>)}</ul>
          <p className="mt-3 text-xs text-fg-3">All figures are estimates calculated from the assumptions you enter. They are not provider quotes, forecasts or financial advice. Money is calculated in whole cents.</p>
        </details>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "critical" | "success" }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3">
      <div className="text-xs text-fg-2">{label}</div>
      <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${tone === "critical" ? "text-critical" : tone === "success" ? "text-success" : ""}`}>{value}</div>
    </div>
  );
}
