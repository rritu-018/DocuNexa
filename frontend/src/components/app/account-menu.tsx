"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronsUpDown, CircleHelp, LogOut, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import { markSignedIn } from "@/lib/session-hint";
import { initials } from "@/lib/utils";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input, Label } from "@/components/ui/input";
import { useSession } from "./session-provider";

/** Who is signed in and where: workspaces, help and signing out. */
export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];

  /** A document belongs to one workspace, so its page is not found in another. */
  function leaveDocument() {
    if (/^\/app\/documents\/(?!upload)/.test(pathname)) router.push("/app/documents");
  }

  async function switchWorkspace(workspaceId: string) {
    if (workspaceId === active?.workspace_id) return;
    setBusy(true);
    try {
      await api.post("/api/v1/auth/active-workspace", { workspace_id: workspaceId });
      leaveDocument();
      router.refresh();
      toast.success("Workspace switched");
    } catch (error) {
      toast.error("Could not switch workspace", { description: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function createWorkspace(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const response = await api.post<{ workspace_id: string }>("/api/v1/workspaces", {
        name: name.trim(),
      });
      await api.post("/api/v1/auth/active-workspace", { workspace_id: response.workspace_id });
      toast.success("Workspace created");
      setCreateOpen(false);
      setName("");
      leaveDocument();
      router.refresh();
    } catch (error) {
      toast.error("Could not create workspace", { description: errorMessage(error) });
    } finally {
      setCreating(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await api.post("/api/v1/auth/logout");
      markSignedIn(false);
      router.push("/login");
      router.refresh();
    } catch (error) {
      toast.error("Could not sign out", { description: errorMessage(error) });
      setBusy(false);
    }
  }

  const badge = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning-fill text-[12px] font-bold text-day-ink">
      {initials(active?.workspace_name ?? session.user.display_name)}
    </span>
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {compact ? (
            <button type="button" className="focus-ring rounded-lg" aria-label="Account and workspaces" disabled={busy}>
              {badge}
            </button>
          ) : (
            <button
              type="button"
              className="focus-ring flex w-full items-center gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-ink/[0.06] data-[state=open]:bg-ink/[0.06] collapsed:justify-center"
              aria-label="Account and workspaces"
              title={active?.workspace_name}
              disabled={busy}
            >
              {badge}
              <span className="min-w-0 flex-1 collapsed:hidden">
                <span className="block truncate text-[14px] font-medium text-ink">
                  {active?.workspace_name ?? "No workspace"}
                </span>
                <span className="block truncate text-[12.5px] text-muted">{session.user.display_name}</span>
              </span>
              <ChevronsUpDown className="size-3.5 shrink-0 text-muted collapsed:hidden" aria-hidden />
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent side={compact ? "bottom" : "top"} align={compact ? "end" : "start"} className="w-64">
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {session.memberships.map((membership) => (
            <DropdownMenuItem
              key={membership.workspace_id}
              onSelect={() => switchWorkspace(membership.workspace_id)}
              className="justify-between"
            >
              <span className="truncate">{membership.workspace_name}</span>
              {membership.workspace_id === active?.workspace_id ? <Check className="size-4" /> : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
            <Plus className="size-4" /> New workspace
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <p className="truncate px-2.5 py-1.5 text-[12.5px] text-muted">{session.user.email}</p>
          <DropdownMenuItem asChild>
            <Link href="/privacy#security">
              <CircleHelp className="size-4" /> Help
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={signOut} disabled={busy}>
            <LogOut className="size-4" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>It has its own documents and members.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createWorkspace} className="space-y-4">
            <div>
              <Label htmlFor="new-workspace-name">Name</Label>
              <Input
                id="new-workspace-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creating} disabled={!name.trim()}>
                Create workspace
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
