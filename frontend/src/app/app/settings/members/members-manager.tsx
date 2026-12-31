"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserMinus } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { Invite, Member, WorkspaceRole } from "@/lib/api/types";
import { Avatar } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InvitePanel } from "./invite-panel";

const assignableRoles: { value: WorkspaceRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "member", label: "Member" },
  { value: "reviewer", label: "Reviewer" },
];

const roleNotes: Record<WorkspaceRole, string> = {
  owner: "Can do everything",
  admin: "Can also manage settings and members, and approve with errors",
  member: "Can upload, correct and approve",
  reviewer: "Can approve, but not upload",
};

export function MembersManager({
  members,
  invites,
  currentUserId,
  viewerRole,
}: {
  members: Member[];
  /** Null when the viewer cannot invite: by role, or in a demo workspace. */
  invites: Invite[] | null;
  currentUserId: string;
  viewerRole: WorkspaceRole;
}) {
  const router = useRouter();
  const canManage = viewerRole === "owner" || viewerRole === "admin";
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);

  function blockedReason(member: Member) {
    if (!canManage) return "Only owners and admins can manage members.";
    if (member.user_id === currentUserId) return "You cannot change your own role.";
    if (member.role === "owner") return "The owner cannot be changed or removed.";
    if (viewerRole === "admin" && member.role === "admin") return "Only the owner can manage another admin.";
    return null;
  }

  async function changeRole(member: Member, role: WorkspaceRole) {
    setBusyId(member.user_id);
    try {
      await api.patch(`/api/v1/workspaces/members/${member.user_id}`, { role });
      toast.success("Role updated", {
        description: `${member.display_name} is now ${role}.`,
      });
      router.refresh();
    } catch (caught) {
      toast.error("Could not change the role", { description: errorMessage(caught) });
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember() {
    if (!removing) return;
    setBusyId(removing.user_id);
    try {
      await api.delete(`/api/v1/workspaces/members/${removing.user_id}`);
      toast.success("Member removed", {
        description: `${removing.display_name} no longer has access to this workspace.`,
      });
      setRemoving(null);
      router.refresh();
    } catch (caught) {
      toast.error("Could not remove the member", { description: errorMessage(caught) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-10">
      <ul className="divide-y divide-line border-b border-line">
        {members.map((member) => {
          const blocked = blockedReason(member);
          const busy = busyId === member.user_id;
          return (
            <li key={member.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
              <Avatar name={member.display_name} size="md" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-[15px] font-medium text-ink">
                  {member.display_name}
                  {member.user_id === currentUserId ? <span className="font-normal text-muted"> (you)</span> : null}
                </p>
                <p className="truncate text-[14px] text-muted">{member.email}</p>
              </div>
              <p className="hidden w-64 text-[14px] text-muted lg:block">{roleNotes[member.role]}</p>
              {blocked ? (
                <p className="w-36 text-[15px] capitalize text-ink-soft" title={blocked}>
                  {member.role}
                </p>
              ) : (
                <Select
                  value={member.role}
                  onValueChange={(value) => changeRole(member, value as WorkspaceRole)}
                  disabled={busy}
                >
                  <SelectTrigger className="h-10 w-36 text-[15px]" aria-label={`Role of ${member.display_name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableRoles.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <div className="w-9">
                {blocked ? null : (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={`Remove ${member.display_name}`}
                    title="Remove"
                    onClick={() => setRemoving(member)}
                  >
                    <UserMinus />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {invites ? <InvitePanel invites={invites} roles={assignableRoles} /> : null}

      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.display_name}?</DialogTitle>
            <DialogDescription>
              Their access ends now. The documents they added stay, and so does their history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={Boolean(busyId)} onClick={removeMember}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
