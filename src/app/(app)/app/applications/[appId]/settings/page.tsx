import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, requireOrg } from "@/lib/authz";
import { withUser } from "@/lib/db";
import { getApplication } from "@/lib/data/apps";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApplicationForm } from "@/components/app/application-form";
import { ConfirmSubmit } from "@/components/app/confirm-button";
import { deleteApplicationAction, setArchivedAction, updateApplicationAction } from "../../actions";

export const metadata: Metadata = { title: "Application settings" };

export default async function AppSettingsPage({ params }: PageProps<"/app/applications/[appId]/settings">) {
  const { appId } = await params;
  const ctx = await requireOrg();
  const app = await withUser(ctx.user.id, (tx) => getApplication(tx, ctx.org.id, appId));
  if (!app) notFound();
  const canWrite = can(ctx.role, "app.write");
  const canDelete = can(ctx.role, "app.delete");
  const archived = app.status === "archived";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title="Application details" description={canWrite ? "Used in the blueprint, risk rules, context and recovery packages." : "Your role can view but not edit these settings."} />
        <CardBody>
          <ApplicationForm
            action={updateApplicationAction.bind(null, app.id)}
            submitLabel="Save changes"
            disabled={!canWrite}
            initial={{
              name: app.name, description: app.description, icon: app.icon, productionUrl: app.production_url, repositoryUrl: app.repository_url,
              primaryBranch: app.primary_branch, environment: app.environment, ownerName: app.owner_name, deploymentProvider: app.deployment_provider,
              databaseProvider: app.database_provider, contextInstructions: app.context_instructions,
            }}
          />
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title={archived ? "Restore application" : "Archive application"} />
          <CardBody className="space-y-3 text-sm text-fg-2">
            <p>{archived ? "Restoring makes the application active again and counts it toward your plan limit." : "Archived applications keep their snapshots and history but are hidden from the portfolio and do not count toward your plan's application limit."}</p>
            <form action={setArchivedAction.bind(null, app.id, !archived)}>
              <Button variant="secondary" disabled={!canWrite}>{archived ? "Restore" : "Archive"}</Button>
            </form>
          </CardBody>
        </Card>
        <Card className="border-critical/40">
          <CardHeader title="Delete application" />
          <CardBody className="space-y-3 text-sm text-fg-2">
            <p>Permanently deletes this application, its snapshots, change history, risks, ownership records and saved layouts. This cannot be undone.</p>
            <form>
              <ConfirmSubmit variant="danger" disabled={!canDelete} title={`Delete ${app.name}?`} description="All snapshots, changes, risks and ownership records for this application will be permanently deleted. Audit log entries are kept." confirmLabel="Delete permanently" formAction={deleteApplicationAction.bind(null, app.id)}>
                Delete application
              </ConfirmSubmit>
            </form>
            {!canDelete && <p className="text-xs text-fg-3">Only owners and admins can delete applications.</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
