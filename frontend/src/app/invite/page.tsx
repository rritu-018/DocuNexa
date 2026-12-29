import type { Metadata } from "next";
import { Logo } from "@/components/brand";
import { PinnedThemeToggle } from "@/components/theme-toggle";
import { getSession } from "@/lib/api/server";
import { InviteView } from "./invite-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Invitation", robots: { index: false } };

export default async function InvitePage() {
  let email: string | null = null;
  try {
    email = (await getSession())?.user.email ?? null;
  } catch {
    email = null;
  }
  return (
    <main id="main-content" tabIndex={-1} className="flex min-h-screen flex-col bg-paper">
      <PinnedThemeToggle />
      <div className="border-b border-line px-4 py-3.5 sm:px-10">
        <Logo />
      </div>
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">
          <InviteView signedInAs={email} />
        </div>
      </div>
    </main>
  );
}
