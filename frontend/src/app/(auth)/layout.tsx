import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand";
import { PinnedThemeToggle } from "@/components/theme-toggle";
import { getSession } from "@/lib/api/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  let session = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  if (session) redirect("/app");

  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1fr_1.1fr]">
      <PinnedThemeToggle />
      <aside className="over-photo relative hidden overflow-hidden px-10 py-9 lg:flex lg:flex-col xl:px-14">
        <Image
          src="/dusk-valley.webp"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover object-[12%_50%]"
        />
        <div className="fog-full absolute inset-0" />
        <Logo tone="inherit" className="relative self-start text-day-ink" />
        <div className="relative my-auto max-w-[30rem] pb-32">
          <p className="section-head font-display text-day-ink">Your documents, minus the retyping</p>
          <p className="lead mt-5 max-w-[24rem] font-medium text-day-soft">
            OCR reads invoices, receipts and EMI statements. AI extracts the fields you name.
          </p>
        </div>
      </aside>

      <main id="main-content" tabIndex={-1} className="flex min-h-screen flex-col">
        <div className="border-b border-line py-3.5 pl-4 pr-16 lg:hidden">
          <Logo />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-10 sm:py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4 text-[14px] text-muted sm:px-10">
          <Link href="/" className="hover:text-ink">
            DocuNexa home
          </Link>
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
        </div>
      </main>
    </div>
  );
}
