import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { PinnedThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { ServiceUnavailableError, requireSession, serverApi } from "@/lib/api/server";
import type { DashboardResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  let session;
  try {
    session = await requireSession();
  } catch (error) {
    if (
      error instanceof ServiceUnavailableError ||
      (error instanceof ApiError && (error.status >= 500 || error.status === 429))
    ) {
      return <ServiceUnavailable />;
    }
    throw error;
  }

  let counts = { pending_review: 0, pending_duplicates: 0 };
  try {
    const dashboard = await serverApi<DashboardResponse>("/api/v1/dashboard?days=30");
    counts = {
      pending_review: dashboard.metrics.pending_review,
      pending_duplicates: dashboard.metrics.pending_duplicates,
    };
  } catch {
    // The workspace shell still renders; page-level states report their own errors.
  }

  return (
    <AppShell session={session} counts={counts}>
      {children}
    </AppShell>
  );
}

function ServiceUnavailable() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-5">
      <PinnedThemeToggle />
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-7 text-center shadow-soft">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-line bg-paper text-warning">
          <WifiOff className="size-5" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-semibold text-ink">DocuNexa is not responding</h1>
        <p className="mt-2.5 text-[14px] leading-relaxed text-muted">
          Your files are safe. Wait a minute, then try again.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button asChild>
            <Link href="/app">Try again</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/">Back to the home page</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
