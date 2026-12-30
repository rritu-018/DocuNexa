"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import type { InvitePreview } from "@/lib/api/types";
import { forgetInvite, pendingInvite, rememberInvite } from "@/lib/pending-invite";
import { markSignedIn } from "@/lib/session-hint";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/primitives";

export function InviteView({ signedInAs }: { signedInAs: string | null }) {
  const router = useRouter();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const fromLink = window.location.hash.slice(1);
      if (fromLink) {
        rememberInvite(fromLink);
        // Keep the secret out of the address bar and the browser history.
        window.history.replaceState(null, "", "/invite");
      }
      const token = fromLink || pendingInvite();
      if (!token) {
        if (active) setError("Open the full link you were sent. This address has no invitation in it.");
        return;
      }
      try {
        const preview = await api.post<InvitePreview>("/api/v1/invites/preview", { token });
        if (active) setInvite(preview);
      } catch (caught) {
        // Only a definite answer discards the link. After a server or network
        // error the same invitation can still work.
        const final = caught instanceof ApiError && [400, 404, 422].includes(caught.status);
        if (final) forgetInvite();
        if (active) setCanRetry(!final);
        if (active) setError(errorMessage(caught, "Could not open the invitation."));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function accept() {
    setBusy(true);
    try {
      await api.post("/api/v1/invites/accept", { token: pendingInvite() });
      forgetInvite();
      toast.success(`You joined ${invite?.workspace_name}`);
      router.push("/app");
      router.refresh();
    } catch (caught) {
      setCanRetry(!(caught instanceof ApiError && caught.status < 500 && caught.status !== 429));
      setError(errorMessage(caught, "Could not accept the invitation."));
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await api.post("/api/v1/auth/logout");
      markSignedIn(false);
      router.push("/login");
      router.refresh();
    } catch (caught) {
      setCanRetry(true);
      setError(errorMessage(caught, "Could not sign out."));
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="space-y-5">
        <Alert tone="danger" title={canRetry ? "That did not work" : "This invitation cannot be used"}>
          {error}
        </Alert>
        {canRetry ? <Button onClick={() => window.location.reload()}>Try again</Button> : null}
        <Button asChild variant="secondary" className={canRetry ? "ml-2" : undefined}>
          <Link href={signedInAs ? "/app" : "/login"}>{signedInAs ? "Go to your workspace" : "Sign in"}</Link>
        </Button>
      </div>
    );
  }
  if (!invite) {
    return (
      <p className="flex items-center gap-2 text-[15px] text-muted">
        <Spinner className="size-4" /> Opening the invitation
      </p>
    );
  }

  const matches = signedInAs?.toLowerCase() === invite.email;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
          Join {invite.workspace_name}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          This invitation is for <strong className="font-medium text-ink">{invite.email}</strong>, with
          the role {invite.role}.
        </p>
      </div>
      {matches ? (
        <Button onClick={accept} loading={busy} size="lg" className="w-full">
          Accept invitation
        </Button>
      ) : signedInAs ? (
        <>
          <Alert tone="warning" title="You are signed in with another address">
            You are signed in as {signedInAs}. Sign in as {invite.email} to accept.
          </Alert>
          <Button onClick={signOut} loading={busy} className="w-full">
            Sign out and switch
          </Button>
        </>
      ) : (
        <div className="grid gap-3">
          <Button asChild size="lg">
            <Link href="/signup">Create an account</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/login">Sign in</Link>
          </Button>
          <p className="text-[13.5px] leading-relaxed text-muted">
            Use {invite.email}. You come back here to accept.
          </p>
        </div>
      )}
    </div>
  );
}
