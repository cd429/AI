import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendShiftReminder(to: string, siteName: string) {
  return resend.emails.send({ from: "SHIFTZULU <noreply@example.com>", to, subject: `Upcoming shift at ${siteName}`, text: "You have a shift tomorrow." });
}
