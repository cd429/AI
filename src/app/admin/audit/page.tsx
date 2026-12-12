import type { Metadata } from "next";
import { withSystem } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit" };

export default async function AdminAudit() {
  const logs = await withSystem(async (tx) => (await tx.query(
    `select l.id, l.action, l.target_type, l.target_id, l.metadata, l.ip, l.created_at, u.email as actor, o.name as org
       from audit_logs l left join users u on u.id = l.actor_id left join organizations o on o.id = l.organization_id
      order by l.created_at desc limit 300`,
  )).rows);
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Platform audit log</h1><p className="text-sm text-fg-2">Latest 300 entries across all organizations, including admin actions.</p></div>
      <Card className="overflow-x-auto">
        <Table>
          <thead><tr><Th>When</Th><Th>Actor</Th><Th>Organization</Th><Th>Action</Th><Th>Target</Th><Th>Details</Th><Th>IP</Th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <Td className="whitespace-nowrap text-xs">{formatDate(l.created_at, true)}</Td>
                <Td className="text-xs">{l.actor ?? "system"}</Td><Td className="text-xs">{l.org ?? "—"}</Td>
                <Td><code className="font-mono text-xs">{l.action}</code></Td>
                <Td className="text-xs text-fg-3">{l.target_type ?? ""}</Td>
                <Td className="max-w-xs truncate font-mono text-[11px] text-fg-3">{Object.keys(l.metadata ?? {}).length ? JSON.stringify(l.metadata) : ""}</Td>
                <Td className="font-mono text-[11px] text-fg-3">{l.ip ?? ""}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
