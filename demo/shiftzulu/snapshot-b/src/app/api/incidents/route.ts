import { z } from "zod";
import { serviceClient } from "@/lib/supabase";
import { summariseIncident } from "@/lib/ai";

const Incident = z.object({ siteId: z.string().uuid(), occurredAt: z.string(), category: z.string(), narrative: z.string().max(10000) });
const RETENTION_DAYS = Number(process.env.INCIDENT_RETENTION_DAYS ?? 365);

export async function GET() {
  const { data } = await serviceClient().from("incidents").select("*").order("occurred_at", { ascending: false }).limit(50);
  return Response.json({ incidents: data ?? [], retentionDays: RETENTION_DAYS });
}

export async function POST(req: Request) {
  const body = Incident.parse(await req.json());
  const aiSummary = await summariseIncident(body.narrative);
  const { data, error } = await serviceClient().from("incidents").insert({ site_id: body.siteId, occurred_at: body.occurredAt, category: body.category, narrative: body.narrative, ai_summary: aiSummary }).select().single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data, { status: 201 });
}
