import type { Metadata } from "next";
import { requireOrg } from "@/lib/authz";
import { PageHeader } from "@/components/app/page-header";
import { CostSimulator } from "@/components/app/cost-simulator";

export const metadata: Metadata = { title: "Cost Intelligence" };

export default async function CostPage() {
  await requireOrg();
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Cost Intelligence"
        description="Model how AI usage, infrastructure and payment fees scale with customers. Your assumptions are saved in this browser only. Live provider cost tracking is planned."
        crumbs={[{ href: "/app", label: "Command Center" }, { label: "Cost Intelligence" }]}
      />
      <CostSimulator />
    </div>
  );
}
