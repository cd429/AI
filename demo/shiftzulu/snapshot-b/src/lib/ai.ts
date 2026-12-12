import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export async function summariseIncident(narrative: string) {
  const res = await client.messages.create({
    model: process.env.INCIDENT_SUMMARY_MODEL ?? "claude-haiku",
    max_tokens: 400,
    messages: [{ role: "user", content: `Summarise this security incident report factually:\n\n${narrative}` }],
  });
  return res.content.map((c) => ("text" in c ? c.text : "")).join("");
}
