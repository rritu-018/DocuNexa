import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand";
import { PinnedThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center bg-paper px-5 text-center"
    >
      <PinnedThemeToggle />
      <Logo />
      <h1 className="mt-10 font-display text-4xl font-semibold text-ink">This page doesn&apos;t exist</h1>
      <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-muted">
        The link may be old, or the document may belong to another workspace.
      </p>
      <div className="mt-7 flex gap-2">
        <Button asChild>
          <Link href="/app">Go to workspace</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/">Back to site</Link>
        </Button>
      </div>
    </main>
  );
}
