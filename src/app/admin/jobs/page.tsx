import type { Metadata } from "next";
import { withSystem } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Failed jobs" };

export default async function AdminJobs() {
  const jobs = await withSystem(async (tx) => (await tx.query(
    `select j.id, j.error, j.source, j.duration_ms, j.created_at, a.name as app, o.name as org
       from scan_jobs j join applications a on a.id = j.application_id join organizations o on o.id = j.organization_id
      where j.status = 'failed' order by j.created_at desc limit 100`,
  )).rows);
  const stripe = await withSystem(async (tx) => (await tx.query("select id, type, error, received_at from stripe_events where error is not null order by received_at desc limit 50")).rows);
  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-semibold">Failed jobs</h1><p className="text-sm text-fg-2">Imports that were rejected or failed, and Stripe webhooks that could not be processed. Stripe retries failed webhooks automatically.</p></div>
      <Card className="overflow-x-auto">
        <Table>
          <thead><tr><Th>When</Th><Th>Organization</Th><Th>Application</Th><Th>Source</Th><Th>Error</Th></tr></thead>
          <tbody>{jobs.map((j) => <tr key={j.id}><Td className="text-xs">{formatDate(j.created_at, true)}</Td><Td>{j.org}</Td><Td>{j.app}</Td><Td>{j.source}</Td><Td className="text-xs text-critical">{j.error}</Td></tr>)}</tbody>
        </Table>
        {jobs.length === 0 && <p className="p-6 text-center text-sm text-fg-3">No failed scan jobs.</p>}
      </Card>
      <Card className="overflow-x-auto">
        <Table>
          <thead><tr><Th>Received</Th><Th>Stripe event</Th><Th>Type</Th><Th>Error</Th></tr></thead>
          <tbody>{stripe.map((e) => <tr key={e.id}><Td className="text-xs">{formatDate(e.received_at, true)}</Td><Td className="font-mono text-xs">{e.id}</Td><Td>{e.type}</Td><Td className="text-xs text-critical">{e.error}</Td></tr>)}</tbody>
        </Table>
        {stripe.length === 0 && <p className="p-6 text-center text-sm text-fg-3">No failed Stripe events.</p>}
      </Card>
    </div>
  );
}
