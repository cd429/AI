import type { Metadata } from "next";
import { withSystem } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { relativeTime } from "@/lib/utils";
import { setFlagAction } from "../actions";

export const metadata: Metadata = { title: "Feature flags" };

export default async function AdminFlags() {
  const flags = await withSystem(async (tx) => (await tx.query("select key, enabled, description, updated_at from feature_flags order by key")).rows);
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Feature flags</h1><p className="text-sm text-fg-2">Platform-wide switches. Changes apply immediately and are written to the audit log.</p></div>
      <Card>
        <ul className="divide-y divide-border">
          {flags.map((f) => (
            <li key={f.key} className="flex items-center justify-between gap-4 px-4 py-3">
              <div><div className="font-mono text-sm">{f.key}</div><div className="text-xs text-fg-2">{f.description}</div><div className="text-[11px] text-fg-3">updated {relativeTime(f.updated_at)}</div></div>
              <div className="flex items-center gap-3">
                <Badge tone={f.enabled ? "success" : "neutral"}>{f.enabled ? "on" : "off"}</Badge>
                <form action={setFlagAction.bind(null, f.key, !f.enabled)}><Button size="sm" variant={f.enabled ? "secondary" : "primary"}>{f.enabled ? "Turn off" : "Turn on"}</Button></form>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="text-xs text-fg-3">Note: <code>stripe_billing</code> is informational; checkout additionally requires Stripe test keys and price IDs in the environment.</p>
    </div>
  );
}
