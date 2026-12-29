import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/primitives";
import { requireSession, serverApi } from "@/lib/api/server";
import type { Invite, Member, WorkspaceSettings } from "@/lib/api/types";
import { MembersManager } from "./members-manager";

export const dynamic = "force-dynamic";

export const metadata = { title: "Members" };

export default async function MembersPage() {
  const session = await requireSession();

  let members: Member[] | null = null;
  let settings: WorkspaceSettings | null = null;
  let invites: Invite[] | null = null;
  let error: string | null = null;
  try {
    [members, settings] = await Promise.all([
      serverApi<Member[]>("/api/v1/workspaces/members"),
      serverApi<WorkspaceSettings>("/api/v1/settings"),
    ]);
    if (!settings.is_demo && (settings.role === "owner" || settings.role === "admin")) {
      invites = await serverApi<Invite[]>("/api/v1/workspaces/invites");
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load workspace members.";
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Members"
        description="Who can upload, review and approve documents in this workspace."
      />

      {error ? (
        <Alert tone="danger" title="Could not load members">
          {error}
        </Alert>
      ) : null}

      {members && settings ? (
        <MembersManager
          members={members}
          invites={invites}
          currentUserId={session.user.id}
          viewerRole={settings.role}
        />
      ) : null}
    </div>
  );
}
