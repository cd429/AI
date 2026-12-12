import { Resend } from "resend";
import { format } from "date-fns";

export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("Unauthorized", { status: 401 });
  const resend = new Resend(process.env.RESEND_API_KEY);
  await resend.emails.send({ from: "SHIFTZULU <noreply@example.com>", to: process.env.INCIDENT_ALERT_EMAIL!, subject: `Incident digest ${format(new Date(), "yyyy-MM-dd")}`, text: "Daily digest" });
  return Response.json({ ok: true });
}
