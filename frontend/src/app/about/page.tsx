import type { Metadata } from "next";
import Link from "next/link";
import { MarketingPage, PageIntro } from "@/components/marketing/content";

export const metadata: Metadata = {
  title: "About",
  description:
    "DocuNexa links every answer to the place in the document it came from. What it does, and what it does not do yet.",
};

const limits = [
  "It holds no SOC 2, ISO 27001, HIPAA or GDPR certification.",
  "It can misread things. Accuracy depends on the scan, and no accuracy figure is claimed.",
  "Without an AI service, it only finds labels typed exactly as they appear in the file.",
  "It doesn't send email yet, so password resets need help from whoever runs the site.",
  "There is no paid plan and no payment system.",
] as const;

export default function AboutPage() {
  return (
    <MarketingPage>
      <PageIntro
        title="An answer is only useful if you can check it"
        intro="The name joins “document” and “nexus”, a link. That is the whole idea: every answer stays linked to the words it came from."
      />
      <section className="mx-auto grid w-full max-w-[1180px] gap-12 px-4 py-14 sm:px-8 sm:py-20 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="font-display text-[clamp(1.75rem,3.2vw,2.4rem)] leading-[1.1] text-ink">
            Why it exists
          </h2>
          <div className="mt-5 max-w-[34rem] space-y-4 text-[17px] leading-[1.65] text-ink-soft">
            <p>
              Someone has to get the dates out of the contract, the totals out of the invoices and
              the names out of the forms. Copying them by hand is slow. Letting software do it
              blindly is risky.
            </p>
            <p>
              DocuNexa does the copying and leaves you the judgement: what it found, where it found
              it, and what looks wrong.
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
          <h2 className="font-display text-[clamp(1.75rem,3.2vw,2.4rem)] leading-[1.1] text-ink">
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
