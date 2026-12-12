import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Network } from "lucide-react";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication, latestSnapshots, listOwnership, listReviews, listRisks } from "@/lib/data/apps";
import { buildGraph, autoLayout } from "@/engine/graph";
import { ArchitectureMap } from "@/components/app/architecture-map";
import { EmptyState } from "@/components/ui/empty";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Architecture Map" };

export default async function ArchitecturePage({ params }: PageProps<"/app/applications/[appId]/architecture">) {
  const { appId } = await params;
  const ctx = await requireOrg();
  const data = await withUser(ctx.user.id, async (tx) => {
    const app = await getApplication(tx, ctx.org.id, appId);
    if (!app) return null;
    const [snap] = await latestSnapshots(tx, appId, 1);
    const layout = (await tx.query("select positions from architecture_layouts where application_id = $1", [appId])).rows[0]?.positions ?? {};
    return { app, snap, layout, reviews: await listReviews(tx, appId), risks: await listRisks(tx, appId), ownership: await listOwnership(tx, appId) };
  });
  if (!data) notFound();
  if (!data.snap) return <EmptyState icon={<Network />} title="No architecture yet" description="The map is generated from an imported snapshot." action={<Link href={`/app/applications/${appId}`} className={buttonVariants()}>Import snapshot</Link>} />;
  const graph = buildGraph(data.snap.blueprint);
  const reviews: Record<string, "user_confirmed" | "rejected"> = {};
  for (const [k, v] of data.reviews) reviews[k] = v.status;
  return (
    <div>
      <p className="mb-3 text-sm text-fg-2">
        Generated from snapshot #{data.snap.sequence}. Nodes come only from detected components; solid edges are supported by repository evidence, dashed edges are inferred. Select a node for evidence, ownership and risks.
      </p>
      <ArchitectureMap
        appId={appId}
        appName={data.app.name}
        graph={graph}
        initialPositions={data.layout}
        autoPositions={autoLayout(graph)}
        reviews={reviews}
        risks={data.risks.filter((r) => r.status === "open").map((r) => ({ id: r.id, title: r.title, severity: r.severity, evidence: r.evidence }))}
        ownership={data.ownership}
        canEdit={can(ctx.role, "review.write")}
      />
    </div>
  );
}
