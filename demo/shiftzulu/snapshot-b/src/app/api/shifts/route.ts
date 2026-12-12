import { z } from "zod";
import { serviceClient } from "@/lib/supabase";

const Shift = z.object({ siteId: z.string().uuid(), startsAt: z.string(), endsAt: z.string() });

export async function GET() {
  const { data } = await serviceClient().from("shifts").select("*").limit(100);
  return Response.json(data ?? []);
}

export async function POST(req: Request) {
  const body = Shift.parse(await req.json());
  const { data, error } = await serviceClient().from("shifts").insert({ site_id: body.siteId, starts_at: body.startsAt, ends_at: body.endsAt }).select().single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data, { status: 201 });
}
