"use client";

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { stroke: "var(--text-3)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12, color: "var(--text)" }, labelStyle: { color: "var(--text-2)" }, cursor: { fill: "var(--surface-2)" } } as const;

export const SEVERITY_COLORS: Record<string, string> = {
  critical: "var(--critical)",
  high: "#f97316",
  moderate: "var(--warning)",
  low: "var(--accent)",
  informational: "var(--text-3)",
};

export function HBarChart({ data, color = "var(--accent)", height = 220, colorKey }: { data: { name: string; value: number; key?: string }[]; color?: string; height?: number; colorKey?: Record<string, string> }) {
  if (data.length === 0) return <p className="py-10 text-center text-xs text-fg-3">No data yet.</p>;
  return (
    <div style={{ height }} role="img" aria-label={data.map((d) => `${d.name}: ${d.value}`).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" />
          <XAxis type="number" allowDecimals={false} {...axis} />
          <YAxis type="category" dataKey="name" width={120} {...axis} />
          <Tooltip {...tooltipStyle} />
          <Bar isAnimationActive={false} dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={18}>
            {data.map((d) => <Cell key={d.name} fill={colorKey?.[d.key ?? d.name] ?? color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendChart({ data, height = 220 }: { data: { date: string; value: number }[]; height?: number }) {
  if (data.every((d) => d.value === 0)) return <p className="py-10 text-center text-xs text-fg-3">No changes recorded in this period.</p>;
  return (
    <div style={{ height }} role="img" aria-label={`Changes per day; total ${data.reduce((s, d) => s + d.value, 0)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" {...axis} minTickGap={24} />
          <YAxis allowDecimals={false} {...axis} />
          <Tooltip {...tooltipStyle} />
          <Line isAnimationActive={false} type="monotone" dataKey="value" name="changes" stroke="var(--cyan)" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
