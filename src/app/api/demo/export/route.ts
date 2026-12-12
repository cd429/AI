import { z } from "zod";
import { getDemo } from "@/lib/demo";
import { attachment } from "@/lib/http";
import { renderContext } from "@/engine/context";
import { buildRecoveryData, renderRecoveryHtml, renderRecoveryMarkdown } from "@/engine/recovery";
import { renderChangeReportJson, renderChangeReportMarkdown } from "@/engine/report";

const query = z.object({
  kind: z.enum(["blueprint", "context", "recovery", "changes"]),
  format: z.enum(["claude", "agents", "markdown", "json", "html"]).default("markdown"),
});

/** Public downloads for the synthetic demo only. No user data is involved. */
export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  const { kind, format } = parsed.data;
  const d = getDemo();
  if (kind === "blueprint") return attachment("shiftzulu-demo-blueprint.json", JSON.stringify(d.b, null, 2), "application/json");
  if (kind === "context") {
    const f = format === "html" ? "markdown" : format;
    const out = renderContext(d.contextInput, f);
    return attachment(out.filename, out.content, out.mime);
  }
  if (kind === "recovery") {
    if (format === "json") return attachment("shiftzulu-demo-recovery.json", JSON.stringify(buildRecoveryData(d.recoveryInput), null, 2), "application/json");
    if (format === "html") return attachment("shiftzulu-demo-recovery.html", renderRecoveryHtml(d.recoveryInput), "text/html");
    return attachment("shiftzulu-demo-recovery.md", renderRecoveryMarkdown(d.recoveryInput), "text/markdown");
  }
  const input = { application: "SHIFTZULU Demo (synthetic)", base: d.snapshotA, target: d.snapshotB, changes: d.changes, generatedAt: new Date(d.snapshotB.createdAt) };
  return format === "json"
    ? attachment("shiftzulu-demo-changes.json", renderChangeReportJson(input), "application/json")
    : attachment("shiftzulu-demo-changes.md", renderChangeReportMarkdown(input), "text/markdown");
}
