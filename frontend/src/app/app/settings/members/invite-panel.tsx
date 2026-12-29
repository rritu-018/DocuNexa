"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Copy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { Invite, WorkspaceRole } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/lib/utils";

export function InvitePanel({
  invites,
  roles,
}: {
  invites: Invite[];
  roles: { value: WorkspaceRole; label: string }[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);

  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy("new");
    setError(null);
    const address = email.trim().toLowerCase();
    try {
      const created = await api.post<{ path: string }>("/api/v1/workspaces/invites", {
        email: address,
        role,
      });
      setLink({ email: address, url: `${window.location.origin}${created.path}` });
      setEmail("");
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not create the invitation."));
    } finally {
      setBusy(null);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it yourself.");
    }
  }

  async function revoke(entry: Invite) {
    setBusy(entry.id);
    try {
      await api.delete(`/api/v1/workspaces/invites/${entry.id}`);
      if (link?.email === entry.email) setLink(null);
      toast.success("Invitation cancelled");
      router.refresh();
    } catch (caught) {
      toast.error("Could not cancel the invitation", { description: errorMessage(caught) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="invite-title">
      <h2 id="invite-title" className="text-[15px] font-semibold text-ink">
        Invite someone
      </h2>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted">
        You get a link to send them yourself. It works once, only for that address, for 7 days.
      </p>
      <form onSubmit={invite} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto] sm:items-end">
        <div>
          <Label htmlFor="invite-email">Email address</Label>
          <Input
            id="invite-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div>
          <Label htmlFor="invite-role">Role</Label>
          <Select value={role} onValueChange={(value) => setRole(value as WorkspaceRole)}>
            <SelectTrigger id="invite-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" loading={busy === "new"}>
          {busy === "new" ? null : <UserPlus />} Create link
        </Button>
      </form>

      {error ? (
        <div className="mt-3">
          <Alert tone="danger" title="No invitation was created">
            {error}
          </Alert>
        </div>
      ) : null}

      {link ? (
        <div className="mt-4" role="status">
          <Label htmlFor="invite-link">Send this link to {link.email}. It is shown only now.</Label>
          <div className="flex gap-2">
            <Input id="invite-link" readOnly value={link.url} onFocus={(event) => event.target.select()} />
            <Button type="button" variant="secondary" onClick={() => copy(link.url)}>
              <Copy /> Copy
            </Button>
          </div>
        </div>
      ) : null}

      {invites.length > 0 ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {invites.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[14px] text-ink">{entry.email}</p>
                <p className="text-[12.5px] text-muted">
                  Invited as {entry.role}, valid until {formatDate(entry.expires_at)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={busy === entry.id}
                onClick={() => revoke(entry)}
                aria-label={`Cancel the invitation for ${entry.email}`}
              >
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
