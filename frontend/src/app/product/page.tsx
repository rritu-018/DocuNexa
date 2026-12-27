import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { features, MarketingPage, PageIntro, PrinciplesGrid } from "@/components/marketing/content";
import { ProductPreview } from "@/components/marketing/product-preview";
import { Button } from "@/components/ui/button";
import { DemoButton } from "@/components/marketing/demo-button";

export const metadata: Metadata = {
  title: "Product",
  description:
    "What PaperTrail does: private uploads, OCR with evidence per field, deterministic validation, human review, duplicate handling and audited CSV exports.",
};

export default function ProductPage() {
  return (
    <MarketingPage>
      <PageIntro
        eyebrow="Product"
        title="Extract, validate, correct, approve — with every decision traceable."
        intro="PaperTrail is a review-first document desk for supplier invoices, receipts, credit notes and purchase orders. It extracts the fields, checks the arithmetic, sends anything uncertain to a person, and exports approved data by default."
      />

      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <div className="max-w-3xl">
            <ProductPreview />
          </div>
          <p className="mt-4 text-[12px] text-muted">
            The review queue from the fictional demo workspace — document on the left, extracted
            fields and their evidence on the right.
          </p>
        </div>
      </section>

      <section className="border-b border-line bg-surface-muted">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <h2 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            How the desk is put together
          </h2>
          <div className="mt-6">
            <PrinciplesGrid />
          </div>
        </div>
      </section>

      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <h2 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            The details that decide whether you can trust it
          </h2>
          <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="bg-surface p-6">
                  <Icon className="size-4 text-pine" />
                  <h3 className="mt-5 text-[13.5px] font-semibold text-ink">{feature.title}</h3>
                  <p className="mt-2 text-[12.5px] leading-[1.7] text-muted">{feature.body}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/workflow">
                See how a document moves through it <ArrowRight />
              </Link>
            </Button>
            <DemoButton variant="secondary" />
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}
