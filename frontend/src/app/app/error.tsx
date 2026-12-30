"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl py-20 text-center">
      <h1 className="font-display text-3xl font-semibold text-ink">This page could not load</h1>
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        Your files are safe. Try again in a moment.
        {error.digest ? ` If it keeps happening, report code ${error.digest}.` : null}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={() => retry()}>
          <RotateCcw /> Try again
        </Button>
        <Button asChild variant="secondary">
          <Link href="/app">Back to overview</Link>
        </Button>
      </div>
    </div>
  );
}
