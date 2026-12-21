import PDFDocument from "pdfkit";
import type { ReportContent } from "./service";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const mdEsc = (s: string) => s.replace(/([\\`*_[\]<>|])/g, "\\$1");
const fmtTime = (iso: string | null, tz: string) => {
  if (!iso) return "unknown";
  const d = new Date(iso);
  return `${d.toLocaleString("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "short" })} (${tz}) · ${iso.slice(0, 16).replace("T", " ")} UTC`;
};
const refList = (r: string[]) => (r.length ? ` [${r.join(", ")}]` : " [needs source]");
const safeHref = (u: string | null) => (u && /^https?:\/\//.test(u) ? u : null);

export function toMarkdown(c: ReportContent, meta: { reportId: string; version: number; snapshotAt: string }): string {
  const tz = c.header.timezone;
  const L: string[] = [];
  L.push(`# ${mdEsc(c.header.title)}`, "");
  L.push(`**${c.header.label}**`, "");
  L.push(`- Generated: ${fmtTime(c.header.generatedAt, tz)}`, `- Workspace: ${c.header.workspace} · mode: ${c.header.mode}`, `- Author: ${c.header.author}`, `- Report ${meta.reportId} · version ${meta.version} · data snapshot ${meta.snapshotAt}`);
  if (c.header.scenarioTime) L.push(`- Scenario clock: ${c.header.scenarioTime}`);
  L.push("", "## Question and scope", "");
  if (c.scope.question) L.push(`Question: ${mdEsc(c.scope.question)}`, "");
  L.push(`- Time window: ${c.scope.since ? fmtTime(c.scope.since, tz) : "unbounded"} → ${c.scope.until ? fmtTime(c.scope.until, tz) : "unbounded"}`);
  if (c.scope.region) L.push(`- Region: ${mdEsc(c.scope.region)}`);
  for (const f of c.scope.filters) L.push(`- Filter: ${mdEsc(f)}`);
  if (c.scope.searched.length) L.push(`- Searched: ${c.scope.searched.map((s) => `${mdEsc(s.source)} (${s.status}, ${s.returned})`).join("; ")}`);
  if (c.scope.notSearched.length) L.push(`- Not searched: ${c.scope.notSearched.length} source(s) — see Methodology.`);
  L.push("", "## Executive summary", "");
  for (const s of c.executiveSummary) L.push(`- ${mdEsc(s.text)}${s.refs.length ? ` [${s.refs.join(", ")}]` : ""}`);
  L.push("", "## Key findings", "");
  for (const f of c.findings) {
    L.push(`### ${f.heading}`, "");
    for (const i of f.items) L.push(`- ${mdEsc(i.statement)} — _${i.kind}, ${i.review}_${refList(i.refs)}${i.conflicts.length ? ` · conflicts: ${i.conflicts.join(", ")}` : ""}`);
    L.push("");
  }
  if (c.notes.length) {
    L.push("## Analyst notes", "");
    for (const n of c.notes) L.push(`- **${n.label}**: ${mdEsc(n.body)}${n.refs.length ? "" : " _(no linked item)_"}`);
    L.push("");
  }
  if (c.chronology.length) {
    L.push("## Chronology", "");
    for (const e of c.chronology) L.push(`- ${e.at ? e.at.slice(0, 16).replace("T", " ") + " UTC" : "time unknown"} (${e.precision}) — ${mdEsc(e.text)} [${e.refs.join(", ")}]`);
    L.push("");
  }
  L.push("## Supporting evidence", "", "| Ref | Title | Publisher | Published | Occurred | Retrieved | Status | Version | Link |", "|---|---|---|---|---|---|---|---|---|");
  for (const e of c.evidence) {
    const href = safeHref(e.url);
    L.push(`| ${e.ref} | ${mdEsc(e.title)} | ${mdEsc(e.publisher)} | ${e.published?.slice(0, 16) ?? "—"} | ${e.occurred ? `${e.occurred.slice(0, 16)} (${e.occurredPrecision})` : e.occurredPrecision ?? "unknown"} | ${e.retrieved?.slice(0, 16) ?? "—"} | ${mdEsc(e.status)}${e.changedSincePrevious ? " · changed" : ""} | ${e.version ?? "—"} | ${href ? `<${href}>` : "—"} |`);
  }
  L.push("");
  const withEx = c.evidence.filter((e) => e.excerpt);
  if (withEx.length) {
    L.push("### Permitted excerpts", "");
    for (const e of withEx) L.push(`> **${e.ref}** ${mdEsc(e.excerpt!)}`, "");
  }
  L.push("## Gaps, exclusions and uncertainty", "");
  for (const g of c.gaps.length ? c.gaps : ["No specific gaps recorded."]) L.push(`- ${mdEsc(g)}`);
  for (const n of c.scope.notSearched) L.push(`- Not searched: ${mdEsc(n.source)} — ${mdEsc(n.reason)}`);
  L.push("- This report cannot establish absence outside the listed coverage.", "");
  L.push("## Methodology", "");
  for (const m of c.methodology) L.push(`- ${mdEsc(m)}`);
  L.push("", "## Open review tasks", "");
  for (const t of c.tasks) L.push(`- [ ] ${mdEsc(t)}`);
  L.push("", "## Review status", "", `${c.review.status === "reviewed-by-owner" ? `Reviewed by owner ${c.review.reviewedAt ?? ""}: ${mdEsc(c.review.note ?? "")}` : "Draft — not yet reviewed by the owner."}`, "");
  L.push("_Not an official agency document, legal finding or certified evidence. Integrity hash is listed in the export manifest._");
  return L.join("\n");
}

export function toHtml(c: ReportContent, meta: { reportId: string; version: number; snapshotAt: string }): string {
  const tz = c.header.timezone;
  const row = (e: ReportContent["evidence"][number]) => {
    const href = safeHref(e.url);
    return `<tr><td>${esc(e.ref)}</td><td>${esc(e.title)}</td><td>${esc(e.publisher)}</td><td>${esc(e.published?.slice(0, 16) ?? "—")}</td><td>${esc(e.occurred ? `${e.occurred.slice(0, 16)} (${e.occurredPrecision})` : (e.occurredPrecision ?? "unknown"))}</td><td>${esc(e.status)}${e.changedSincePrevious ? " · changed" : ""}</td><td>${href ? `<a href="${esc(href)}" rel="noopener noreferrer">link</a>` : "—"}</td></tr>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(c.header.title)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#111}h1{font-size:24px}h2{font-size:18px;margin-top:28px;border-bottom:1px solid #ccc}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}.label{display:inline-block;padding:2px 8px;border:1px solid #a66;color:#822;font-weight:600}blockquote{border-left:3px solid #999;margin:6px 0;padding:2px 10px;color:#333}@media print{a{color:#000}}</style></head><body>
<h1>${esc(c.header.title)}</h1><p class="label">${esc(c.header.label)}</p>
<p>Generated ${esc(fmtTime(c.header.generatedAt, tz))} · ${esc(c.header.workspace)} · report ${esc(meta.reportId)} v${meta.version} · snapshot ${esc(meta.snapshotAt)}</p>
<h2>Question and scope</h2><p>${esc(c.scope.question ?? "—")}</p><p>Window: ${esc(c.scope.since ?? "unbounded")} → ${esc(c.scope.until ?? "unbounded")}${c.scope.region ? ` · Region: ${esc(c.scope.region)}` : ""}</p>
<h2>Executive summary</h2><ul>${c.executiveSummary.map((s) => `<li>${esc(s.text)}${s.refs.length ? ` [${esc(s.refs.join(", "))}]` : ""}</li>`).join("")}</ul>
<h2>Key findings</h2>${c.findings.map((f) => `<h3>${esc(f.heading)}</h3><ul>${f.items.map((i) => `<li>${esc(i.statement)} — <em>${esc(i.kind)}, ${esc(i.review)}</em>${esc(refList(i.refs))}${i.conflicts.length ? ` · conflicts ${esc(i.conflicts.join(", "))}` : ""}</li>`).join("")}</ul>`).join("")}
${c.notes.length ? `<h2>Analyst notes</h2><ul>${c.notes.map((n) => `<li><strong>${esc(n.label)}</strong>: ${esc(n.body)}</li>`).join("")}</ul>` : ""}
${c.chronology.length ? `<h2>Chronology</h2><ul>${c.chronology.map((e) => `<li>${esc(e.at ?? "time unknown")} (${esc(e.precision)}) — ${esc(e.text)} [${esc(e.refs.join(", "))}]</li>`).join("")}</ul>` : ""}
<h2>Supporting evidence</h2><table><thead><tr><th>Ref</th><th>Title</th><th>Publisher</th><th>Published (UTC)</th><th>Occurred</th><th>Status</th><th>Link</th></tr></thead><tbody>${c.evidence.map(row).join("")}</tbody></table>
${c.evidence.filter((e) => e.excerpt).map((e) => `<blockquote><strong>${esc(e.ref)}</strong> ${esc(e.excerpt!)}</blockquote>`).join("")}
<h2>Gaps and uncertainty</h2><ul>${[...c.gaps, ...c.scope.notSearched.map((n) => `Not searched: ${n.source} — ${n.reason}`), "This report cannot establish absence outside the listed coverage."].map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
<h2>Methodology</h2><ul>${c.methodology.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
<h2>Open review tasks</h2><ul>${c.tasks.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
<h2>Review status</h2><p>${esc(c.review.status === "reviewed-by-owner" ? `Reviewed by owner: ${c.review.note ?? ""}` : "Draft — not yet reviewed by the owner.")}</p>
<p><em>Not an official agency document, legal finding or certified evidence.</em></p></body></html>`;
}

export function toCsv(c: ReportContent): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ["ref", "record_id", "version", "title", "publisher", "url", "published_utc", "occurred_utc", "occurred_precision", "retrieved_utc", "status", "excerpt_policy", "relevance", "label"];
  const rows = c.evidence.map((e) => [e.ref, e.recordId ?? e.attachmentId, e.version, e.title, e.publisher, e.url, e.published, e.occurred, e.occurredPrecision, e.retrieved, e.status, e.excerptPolicy, e.relevance, c.header.label].map(cell).join(","));
  return [head.join(","), ...rows].join("\r\n");
}

export async function toPdf(c: ReportContent, meta: { reportId: string; version: number; snapshotAt: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: "LETTER", margins: { top: 56, bottom: 56, left: 56, right: 56 }, info: { Title: c.header.title, Author: "NEXAVRYN (local)", Subject: c.header.label }, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on("data", (d: Buffer) => chunks.push(d));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const tz = c.header.timezone;
  const H = (t: string) => {
    doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor("#000").text(t);
    doc.moveDown(0.3).font("Helvetica").fontSize(10);
  };
  const bullet = (t: string) => doc.font("Helvetica").fontSize(10).text(`•  ${t}`, { indent: 0, paragraphGap: 2 });
  doc.font("Helvetica-Bold").fontSize(18).text(c.header.title);
  doc.moveDown(0.3).font("Helvetica-Bold").fontSize(10).fillColor("#8a1f1f").text(c.header.label.toUpperCase());
  doc.fillColor("#000").font("Helvetica").fontSize(9).text(`Generated ${fmtTime(c.header.generatedAt, tz)} · ${c.header.workspace} · report ${meta.reportId} v${meta.version} · snapshot ${meta.snapshotAt}`);
  H("Question and scope");
  doc.text(c.scope.question ?? "—");
  doc.text(`Window: ${c.scope.since ?? "unbounded"} → ${c.scope.until ?? "unbounded"}${c.scope.region ? ` · Region: ${c.scope.region}` : ""}`);
  H("Executive summary");
  for (const s of c.executiveSummary) bullet(`${s.text}${s.refs.length ? ` [${s.refs.join(", ")}]` : ""}`);
  H("Key findings");
  for (const f of c.findings) {
    doc.moveDown(0.3).font("Helvetica-Bold").fontSize(10.5).text(f.heading);
    for (const i of f.items) bullet(`${i.statement} — ${i.kind}, ${i.review}${refList(i.refs)}${i.conflicts.length ? ` · conflicts ${i.conflicts.join(", ")}` : ""}`);
  }
  if (c.notes.length) {
    H("Analyst notes");
    for (const n of c.notes) bullet(`${n.label}: ${n.body}`);
  }
  if (c.chronology.length) {
    H("Chronology");
    for (const e of c.chronology) bullet(`${e.at ? e.at.slice(0, 16).replace("T", " ") + " UTC" : "time unknown"} (${e.precision}) — ${e.text} [${e.refs.join(", ")}]`);
  }
  H("Supporting evidence");
  for (const e of c.evidence) {
    doc.font("Helvetica-Bold").fontSize(9.5).text(`${e.ref}  ${e.title}`, { continued: false });
    doc.font("Helvetica").fontSize(8.5).text(`${e.publisher} · published ${e.published?.slice(0, 16) ?? "—"} · occurred ${e.occurred ? `${e.occurred.slice(0, 16)} (${e.occurredPrecision})` : (e.occurredPrecision ?? "unknown")} · retrieved ${e.retrieved?.slice(0, 16) ?? "—"} · ${e.status} · v${e.version ?? "—"}${e.changedSincePrevious ? " · changed since previous version" : ""}`);
    const href = safeHref(e.url);
    if (href) doc.fillColor("#1a4f8a").text(href, { link: href, underline: true }).fillColor("#000");
    if (e.excerpt) doc.font("Helvetica-Oblique").text(`“${e.excerpt}”`);
    doc.moveDown(0.4);
  }
  H("Gaps and uncertainty");
  for (const g of [...c.gaps, ...c.scope.notSearched.map((n) => `Not searched: ${n.source} — ${n.reason}`), "This report cannot establish absence outside the listed coverage."]) bullet(g);
  H("Methodology");
  for (const m of c.methodology) bullet(m);
  H("Open review tasks");
  for (const t of c.tasks) bullet(t);
  H("Review status");
  doc.text(c.review.status === "reviewed-by-owner" ? `Reviewed by owner: ${c.review.note ?? ""}` : "Draft — not yet reviewed by the owner.");
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.font("Helvetica").fontSize(8).fillColor("#555").text(`${c.header.label} · ${meta.reportId} v${meta.version} · page ${i + 1} of ${range.count}`, 56, doc.page.height - 40, { width: doc.page.width - 112, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
}
