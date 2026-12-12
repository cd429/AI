import "server-only";
import { env } from "./env";

// Transactional email through the Resend REST API. When RESEND_API_KEY is not
// set in development, the message is printed to the server console instead so
// the founder can click verification links locally. In production without a
// key, sending fails loudly rather than silently dropping mail.
export async function sendEmail(msg: { to: string; subject: string; text: string }) {
  const key = env.resendApiKey;
  if (!key) {
    if (env.devEmailToConsole) {
      console.info(`\n[dev email] to=${msg.to}\nsubject: ${msg.subject}\n${msg.text}\n`);
      return { delivered: false, devConsole: true };
    }
    throw new Error("Email is not configured (RESEND_API_KEY missing).");
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.emailFrom, to: [msg.to], subject: msg.subject, text: msg.text }),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
  return { delivered: true, devConsole: false };
}
