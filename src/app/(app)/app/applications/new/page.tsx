import type { Metadata } from "next";
import { requirePermission } from "@/lib/authz";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { ApplicationForm } from "@/components/app/application-form";
import { createApplicationAction } from "../actions";

export const metadata: Metadata = { title: "New application" };

export default async function NewApplicationPage() {
  await requirePermission("app.write");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Create application" description="Describe the application. You'll upload a repository snapshot on the next screen." crumbs={[{ href: "/app/applications", label: "Portfolio" }, { label: "New" }]} />
      <Card><CardBody><ApplicationForm action={createApplicationAction} submitLabel="Create application" /></CardBody></Card>
    </div>
  );
}
