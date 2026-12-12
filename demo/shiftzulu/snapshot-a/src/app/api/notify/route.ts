import { sendShiftReminder } from "@/lib/email";

export async function POST(req: Request) {
  const { to, site } = await req.json();
  await sendShiftReminder(to, site);
  return Response.json({ ok: true });
}
