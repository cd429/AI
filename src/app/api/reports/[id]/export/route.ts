import { z } from "zod";
import { route, searchParams } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { getReport, recordExport, type ReportContent } from "@/modules/reports/service";
import { toCsv, toHtml, toMarkdown, toPdf } from "@/modules/reports/render";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const Q = z.object({ format: z.enum(["md", "html", "pdf", "json", "csv"]), version: z.coerce.number().int().positive().optional() });
const TYPES: Record<string, string> = { md: "text/markdown; charset=utf-8", html: "text/html; charset=utf-8", pdf: "application/pdf", json: "application/json; charset=utf-8", csv: "text/csv; charset=utf-8" };
/** Exports are GET downloads of an immutable version; each is logged with a sha256 so the manifest can be checked later. */
export const GET = route<{ id: string }>({}, async ({ req, ctx, params }) => {
  const { format, version } = searchParams(req, Q);
  const r = (await getReport(ctx, params.id, version)) as { report: { id: string; title: string }; version: { version: number; content: ReportContent; snapshot_at: string } | null };
  if (!r.version) throw new AppError("not_found", "Report version not found.");
  const c = r.version.content;
  const meta = { reportId: r.report.id, version: r.version.version, snapshotAt: r.version.snapshot_at };
  let bytes: Buffer | string;
  if (format === "md") bytes = toMarkdown(c, meta);
  else if (format === "html") bytes = toHtml(c, meta);
  else if (format === "csv") bytes = toCsv(c);
  else if (format === "json") bytes = JSON.stringify({ meta, content: c }, null, 2);
  else bytes = await toPdf(c, meta);
  const hash = await recordExport(ctx, r.report.id, r.version.version, format, bytes);
  const safe = r.report.title.replace(/[^a-z0-9-_ ]/gi, "").trim().replace(/\s+/g, "-").slice(0, 60) || "report";
  const buf = typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes;
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": TYPES[format]!,
      "content-disposition": `attachment; filename="${safe}-v${r.version.version}.${format}"`,
      "x-content-sha256": hash,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
});
