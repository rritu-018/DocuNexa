import type { Metadata } from "next";
import Link from "next/link";
import { MarketingPage, PageIntro } from "@/components/marketing/content";
import { EMAIL_ENABLED } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description:
    "DocuNexa gets the data finance teams need out of their documents with OCR and AI. Why it exists, and what it does not do yet.",
};

const limits = [
  "It holds no SOC 2, ISO 27001, HIPAA or GDPR certification.",
  "It can misread things. Accuracy depends on the scan, and no accuracy figure is claimed.",
  "Without an AI service, it only finds labels typed exactly as they appear in the file.",
  ...(EMAIL_ENABLED
    ? []
    : ["It doesn't send email yet, so password resets need help from whoever runs the site."]),
  "There is no paid plan and no payment system.",
];

export default function AboutPage() {
  return (
    <MarketingPage>
      <PageIntro
        title="Nobody should retype a statement"
        intro="The name joins “document” and “nexus”, a link: between the file you have and the data you need."
      />
      <section className="site-container grid gap-14 pb-24 pt-10 sm:pb-36 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="section-head font-display text-ink">
            Why it exists
          </h2>
          <div className="mt-5 max-w-[34rem] space-y-4 text-[17px] leading-[1.65] text-ink-soft">
            <p>
              Someone has to get the totals out of the invoices, the tax out of the receipts and the
              principal and interest out of every EMI statement. Copying them by hand is slow, and
              every finance team wants them laid out differently.
            </p>
            <p>
              DocuNexa lets you say what you need in plain words. OCR reads the page, AI extracts the
              data in the form you asked for, and you confirm it before it is used.
            </p>
            <p>
              The code is open source.{" "}
              <Link
                href="https://github.com/rritu-018/DocuNexa"
                className="text-accent underline underline-offset-4"
              >
                Read it on GitHub
              </Link>{" "}
              or run it on your own server.
            </p>
          </div>
        </div>
        <div>
          <h2 className="section-head font-display text-ink">
            What it doesn&apos;t do
          </h2>
          <ul className="mt-5 divide-y divide-line border-y border-line text-[17px] leading-[1.55] text-ink-soft">
            {limits.map((limit) => (
              <li key={limit} className="py-3.5">
                {limit}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </MarketingPage>
  );
}
