import type { Metadata } from "next";
import { PLANS } from "@/config/plans";
import { priceIdFor } from "@/lib/billing";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { money } from "@/lib/utils";

export const metadata: Metadata = { title: "Plans" };

export default function AdminPlans() {
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Plan configuration</h1><p className="text-sm text-fg-2">Plans and entitlements are defined in one place, <code className="font-mono">src/config/plans.ts</code>, and enforced on the server. They are read-only here so pricing changes go through code review. Stripe price IDs come from environment variables.</p></div>
      <Card className="overflow-x-auto">
        <Table>
          <thead><tr><Th>Plan</Th><Th>Price</Th><Th>Apps</Th><Th>Scans / mo</Th><Th>Snapshots kept</Th><Th>Members</Th><Th>Recovery</Th><Th>Audit log</Th><Th>Stripe price</Th></tr></thead>
          <tbody>
            {PLANS.map((p) => (
              <tr key={p.id}>
                <Td className="font-medium">{p.name}</Td>
                <Td className="font-mono">{p.priceMonthlyCents === null ? "custom" : money(p.priceMonthlyCents)}</Td>
                <Td>{p.limits.applications}</Td><Td>{p.limits.scansPerMonth}</Td><Td>{p.limits.snapshotsRetained}</Td><Td>{p.limits.members}</Td>
                <Td>{p.features.recoveryPackages ? "yes" : "no"}</Td><Td>{p.features.auditLog ? "yes" : "no"}</Td>
                <Td>{p.stripePriceEnv ? (priceIdFor(p.id) ? <Badge tone="success">{p.stripePriceEnv} set</Badge> : <Badge tone="warning">{p.stripePriceEnv} missing</Badge>) : "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
