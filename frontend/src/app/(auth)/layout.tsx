import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand";
import { getSession } from "@/lib/api/server";

export const dynamic = "force-dynamic";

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
      <aside className="hidden bg-field px-10 py-9 text-white lg:flex lg:flex-col xl:px-14">
        <Logo tone="light" className="self-start" />
        <div className="my-auto max-w-[460px] py-14">
          <p className="font-display text-[clamp(2.2rem,3.4vw,3.25rem)] leading-[1.05] tracking-[-0.03em]">
            Ask any document. See where the answer came from.
          </p>
          <figure className="mt-12 rounded-[3px] bg-white px-7 py-6 text-[#2c365f] shadow-[0_24px_60px_-20px_rgba(8,14,60,0.5)]">
            <blockquote className="text-[17px] leading-[1.7]">
              The tenant shall pay <mark className="marker">rent of £1,450 per month</mark>, due on
              the first day of each month.
            </blockquote>
            <figcaption className="mt-4 flex items-baseline justify-between gap-4 border-t border-[#d5ddf0] pt-4">
              <span className="text-[15px] text-[#59638a]">Monthly rent</span>
              <span className="text-[20px] font-bold text-[#10183b]">£1,450</span>
            </figcaption>
          </figure>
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
