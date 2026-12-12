import "server-only";
import { headers } from "next/headers";
import type { Tx } from "./db";

export async function audit(tx: Tx, entry: { orgId: string | null; actorId: string | null; action: string; targetType?: string; targetId?: string; metadata?: Record<string, unknown> }) {
  let ip: string | null = null;
  try {
    const h = await headers();
    ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64) || null;
  } catch {
    ip = null;
  }
  await tx.query(
    "insert into audit_logs (organization_id, actor_id, action, target_type, target_id, metadata, ip) values ($1,$2,$3,$4,$5,$6,$7)",
    [entry.orgId, entry.actorId, entry.action, entry.targetType ?? null, entry.targetId ?? null, JSON.stringify(entry.metadata ?? {}), ip],
  );
}
