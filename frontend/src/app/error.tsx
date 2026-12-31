"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Catches what app/app/error.tsx cannot: errors in the layouts themselves. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center bg-paper px-5 text-center"
    >
      <h1 className="font-display text-3xl font-semibold text-ink">This page could not load</h1>
      <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-muted">
        Something went wrong on our side. Try again in a moment.
      </p>
      <div className="mt-6 flex gap-2">
        <Button onClick={() => retry()}>
          <RotateCcw /> Try again
        </Button>
        <Button asChild variant="secondary">
          <Link href="/">Back to the home page</Link>
        </Button>
      </div>
    </main>
  );
}
