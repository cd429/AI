import type { Metadata } from "next";
import { requireUser } from "@/lib/authz";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SubmitButton } from "@/components/app/form-bits";
import { acceptInvitationAction } from "../workspace-actions";

export const metadata: Metadata = { title: "Accept invitation" };

export default async function InvitePage({ searchParams }: PageProps<"/app/invite">) {
  const user = await requireUser();
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  return (
    <div className="mx-auto max-w-md pt-10">
      <Card>
        <CardHeader title="Join organization" description={`Signed in as ${user.email}`} />
        <CardBody className="space-y-4 text-sm text-fg-2">
          {sp.error || !token ? (
            <p role="alert" className="text-critical">This invitation is invalid, expired, revoked, or was sent to a different email address. Ask an admin to send a new one.</p>
          ) : (
            <>
              <p>Accept this invitation to join the organization with the role chosen by the person who invited you. Invitations only work for the email address they were sent to.</p>
              <form action={acceptInvitationAction}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton>Accept invitation</SubmitButton>
              </form>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
