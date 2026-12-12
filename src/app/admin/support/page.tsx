import type { Metadata } from "next";
import { withSystem } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { closeSupportAction } from "../actions";

export const metadata: Metadata = { title: "Support" };

export default async function AdminSupport() {
  const rows = await withSystem(async (tx) => (await tx.query("select id, email, name, topic, message, status, created_at from support_requests order by (status = 'open') desc, created_at desc limit 100")).rows);
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Support requests</h1><p className="text-sm text-fg-2">Messages sent from the public contact form. Reply by email.</p></div>
      {rows.length === 0 ? <Card><p className="p-6 text-center text-sm text-fg-3">No support requests yet.</p></Card> : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={r.status === "open" ? "warning" : "neutral"}>{r.status}</Badge><Badge tone="outline">{r.topic}</Badge>
                <span className="font-medium">{r.name ?? "—"}</span><span className="text-fg-3">{r.email}</span>
                <span className="ml-auto text-xs text-fg-3">{formatDate(r.created_at, true)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-fg-2">{r.message}</p>
              {r.status === "open" && <form action={closeSupportAction.bind(null, r.id)} className="mt-2"><Button size="sm" variant="secondary">Mark closed</Button></form>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
