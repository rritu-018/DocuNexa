import Link from "next/link";
import { ArrowRight, Fingerprint, ShieldCheck, Workflow } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DemoButton } from "@/components/marketing/demo-button";
import { DEMO_ENABLED } from "@/lib/demo";
import { ProductPreview } from "@/components/marketing/product-preview";

const highlights = [
  ["Storage", "Private, signed access"],
  ["Extraction", "OCR + explainable rules"],
  ["Review", "Human corrections held"],
  ["Exports", "CSV, injection-safe"],
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />

      <main id="main-content" tabIndex={-1}>
        {/* Hero */}
        <section>
          <div className="mx-auto grid w-full max-w-[1180px] items-center gap-10 px-4 pb-14 pt-10 sm:px-8 sm:pb-16 sm:pt-14 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:pb-24 lg:pt-24">
            <div className="max-w-xl">
              <Badge variant="outline" className="text-ink-soft">
                Review-first document intake
              </Badge>

              <h1 className="mt-5 font-display text-[clamp(2rem,8vw,4rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-ink sm:mt-6 sm:leading-[1.02]">
                Every invoice leaves a trail.
              </h1>

              <p className="mt-5 text-[15px] leading-[1.75] text-ink-soft sm:mt-6">
                Upload bills, receipts and credit notes. DocuNexa reads the fields, checks the
                arithmetic, and hands anything uncertain to a person. Corrections are recorded,
                approvals are gated, and exports are approved-only by default.
              </p>

              <div className="mt-7 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <Link href="/signup">
                    Create a workspace <ArrowRight />
                  </Link>
                </Button>
                <DemoButton variant="secondary" label="Open demo workspace" className="w-full sm:w-auto" />
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted sm:mt-8 sm:gap-x-5">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-pine" />
                  No AI key required
                </span>
                {DEMO_ENABLED ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Fingerprint className="size-3.5 text-pine" />
                    Demo data is fictional
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <Workflow className="size-3.5 text-pine" />
                  Real worker, not a mockup
                </span>
              </div>
            </div>

            <ProductPreview />
          </div>
        </section>

        {/* Trust row */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-px bg-line px-4 py-px min-[480px]:grid-cols-2 sm:px-8 lg:grid-cols-4">
            {highlights.map(([label, value]) => (
              <div key={label} className="bg-surface px-5 py-4 sm:py-5 sm:px-7">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {label}
                </p>
                <p className="mt-1 text-[13px] font-medium text-ink">{value}</p>
              </div>
            ))}
          </div>
        </section>

      </main>

      <SiteFooter />
    </div>
  );
}
