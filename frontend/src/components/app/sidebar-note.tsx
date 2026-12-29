"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck, X } from "lucide-react";
import { useSession } from "./session-provider";

const KEY = "docunexa:note-closed";
const CHANGED = "docunexa:note-changed";

// Also covers this visit when the browser blocks storage.
const closedNow = new Set<string>();

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function isClosed(workspaceId: string) {
  if (closedNow.has(workspaceId)) return true;
  try {
    return localStorage.getItem(`${KEY}:${workspaceId}`) === "1";
  } catch {
    return false;
  }
}

function close(workspaceId: string) {
  closedNow.add(workspaceId);
  try {
    localStorage.setItem(`${KEY}:${workspaceId}`, "1");
  } catch {
    // Storage is blocked: the note stays closed until the page is reloaded.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** An introduction shown in each workspace until it is closed there. */
export function SidebarNote({ onNavigate }: { onNavigate?: () => void }) {
  const session = useSession();
  const workspaceId = session.active_workspace_id ?? session.memberships[0]?.workspace_id ?? "";
  // The server cannot know, so it leaves the note out rather than flash a closed one.
  const closed = useSyncExternalStore(
    subscribe,
    () => isClosed(workspaceId),
    () => true,
  );
  if (closed) return null;

  return (
    <section aria-label="About approvals" className="relative px-5 pb-5 pt-3 collapsed:hidden">
      <button
        type="button"
        onClick={() => close(workspaceId)}
        className="focus-ring absolute right-3 top-1.5 rounded-md p-2 text-muted transition-colors hover:bg-ink/[0.08] hover:text-ink"
        aria-label="Close this note"
        title="Close"
      >
        <X className="size-3.5" />
      </button>
      <div className="flex items-center gap-2 pr-7">
        <ShieldCheck className="size-3.5 shrink-0 text-ink/75" />
        <p className="text-[12.5px] font-medium text-ink">You have the last word</p>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-ink/65">
        If the numbers don&apos;t add up, a document can&apos;t be approved without a written reason.
      </p>
      <Link
        href="/privacy#security"
        onClick={onNavigate}
        className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] text-ink/85 underline underline-offset-2 hover:text-ink"
      >
        How your files are protected <ArrowUpRight className="size-2.5" />
      </Link>
    </section>
  );
}
