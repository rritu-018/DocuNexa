import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingPage, PageIntro, PrinciplesGrid } from "@/components/marketing/content";
import { Button } from "@/components/ui/button";
import { DemoButton } from "@/components/marketing/demo-button";

export const metadata: Metadata = {
  title: "About",
  description:
    "PaperTrail is built around the exceptions: the mismatched total, the duplicate upload, the receipt OCR mangled. Honest about what it does not claim.",
};

export default function AboutPage() {
  return (
    <MarketingPage>
      <PageIntro
        eyebrow="About PaperTrail"
        title="Built for the awkward parts of document management."
        intro={
          <>
            Most document tools stop at a green checkmark. PaperTrail is built around the
            exceptions: the mismatched total, the duplicate upload, the receipt that OCR mangled,
            the correction somebody made at 4:55pm. It keeps the evidence next to the value, makes
            the decision explicit, and writes down who did what.
          </>
        }
      />

      <section className="border-b border-line bg-surface-muted">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <PrinciplesGrid />
        </div>
      </section>

      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <div className="grid max-w-3xl gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <h2 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
                What this build is — and isn&apos;t
              </h2>
              <p className="mt-4 text-[14px] leading-[1.8] text-ink-soft">
                This repository is a complete, self-hostable reference implementation. It makes no
                certification claims and invents no customers or benchmarks.
              </p>
            </div>
            <ul className="space-y-2.5 text-[13.5px] leading-[1.7] text-ink-soft">
              <li>No SOC 2, ISO 27001, HIPAA or GDPR certification is claimed.</li>
              <li>By default there is no AI provider — the deterministic extractor is not an LLM, and results are labelled as such.</li>
              <li>No email delivery provider is connected; password-reset tokens appear only in development.</li>
              <li>No payment processor or subscription billing is connected.</li>
              <li>Storage is a private directory on this machine; there is no S3 adapter yet.</li>
              <li>OCR accuracy depends on scan quality and is never presented as guaranteed.</li>
            </ul>
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/signup">
                Create a workspace <ArrowRight />
              </Link>
            </Button>
            <DemoButton variant="secondary" />
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}
