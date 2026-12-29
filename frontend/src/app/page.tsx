import Image from "next/image";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DemoButton } from "@/components/marketing/demo-button";
import { ExtractExample } from "@/components/marketing/extract-example";

/** Tesseract's own output for public/emi-statement.webp, without the address and footnote. */
const OCR_TEXT = [
  "Calder Ridge Capital Limited",
  "EMI statement",
  "Statement number: CRC-2026-118204",
  "Statement date: 15 December 2026",
  "Borrower: Example Logistics Private Limited",
  "Loan account: TL-4407-219356",
  "Loan amount: INR 48,00,000.00",
  "Interest rate: 10.50% per year, reducing balance",
  "Monthly EMI: INR 1,22,896.22",
  "Due date Principal Interest EMI paid Balance",
  "05 Aug 2026 80,896.22 42,000.00 1,22,896.22 47,19,103.78",
  "05 Sep 2026 81,604.06 41,292.16 1,22,896.22 46,37,499.72",
  "05 Oct 2026 82,318.10 40,578.12 1,22,896.22 45,55,181.62",
  "05 Nov 2026 83,038.38 39,857.84 1,22,896.22 44,72,143.24",
  "05 Dec 2026 83,764.97 39,131.25 1,22,896.22 43,88,378.27",
  "Total 4,11,621.73 2,02,859.37 6,14,481.10",
  "Outstanding balance: INR 43,88,378.27",
] as const;

const documents = [
  { kind: "Invoices and credit notes", data: "Supplier, number, tax, total, due date", how: "Usual fields filled in, totals checked" },
  { kind: "Receipts", data: "Merchant, date, tax, amount paid", how: "Usual fields filled in, totals checked" },
  { kind: "EMI and loan statements", data: "Borrower, account, principal, interest, balance", how: "You name the fields" },
  { kind: "Bank statements and contracts", data: "Transactions, parties, dates, payment terms", how: "You name the fields" },
] as const;

const checks = [
  {
    title: "Not in the file? It says so",
    body: "A missing answer stays empty and is flagged. It is never filled with a guess.",
  },
  {
    title: "Numbers get added up",
    body: "On invoices, receipts and purchase orders, totals, tax and dates are checked before you approve.",
  },
  {
    title: "You have the last word",
    body: "Correct any value. Reading the file again never overwrites what you fixed.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader overPhoto />

      <main id="main-content" tabIndex={-1}>
        <section className="over-photo relative -mt-18 overflow-hidden">
          <Image
            src="/dusk-valley.webp"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-[60%_50%]"
          />
          <div className="fog-left absolute inset-0" />
          <div className="site-container relative grid min-h-svh items-center gap-10 pb-16 pt-28 lg:grid-cols-2 lg:gap-16 lg:pb-14 lg:pt-24">
            <div>
              <h1 className="hero-head max-w-[12ch] font-display text-day-ink">
                Your documents, minus&nbsp;the retyping
              </h1>
              <p className="lead mt-6 max-w-[29rem] font-medium text-day-soft">
                Upload a document, say what you need, and get it back in the format you want.
              </p>
              <DemoButton variant="on-photo" label="Open a demo workspace" className="mt-8" />
            </div>
            <ExtractExample />
          </div>
        </section>

        <section className="site-container pt-20 sm:pt-32">
          <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2 lg:items-end">
            <h2 className="section-head max-w-[14ch] font-display text-ink">
              OCR turns the picture into text
            </h2>
            <p className="lead max-w-[32rem] text-ink-soft">
              Lenders and suppliers still send scans. This is what DocuNexa&apos;s OCR read from this EMI statement.
            </p>
          </div>
          <div className="mt-12 grid gap-8 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl bg-paper-deep px-6 dark:bg-well pt-8 sm:px-14 sm:pt-12">
              <Image
                src="/emi-statement.webp"
                alt="A scanned EMI statement with the loan details, five monthly payments and an outstanding balance of INR 43,88,378.27"
                width={1100}
                height={1274}
                className="h-auto w-full rounded-t-md shadow-lift"
              />
            </div>
            <ul className="numeric flex flex-col justify-between divide-y divide-line border-y border-line text-[16px] text-ink-soft">
              {OCR_TEXT.map((line) => (
                <li key={line} className="flex flex-1 items-center py-2">
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="site-container pt-24 sm:pt-44">
          <h2 className="section-head max-w-[17ch] font-display text-ink">
            AI pulls out only what you asked for
          </h2>
          <p className="lead mt-5 max-w-[40rem] text-ink-soft">
            A loan account number, a list of charges or a full repayment table. The file stays beside
            the result, so checking takes a glance.
          </p>
          <figure className="mt-12">
            <Image
              src="/product-emi.webp"
              alt="An EMI statement open in DocuNexa, with the request and the extracted values beside the file"
              width={1440}
              height={900}
              className="h-auto w-full rounded-2xl shadow-lift outline-1 -outline-offset-1 outline-light/10"
            />
            <figcaption className="mt-4 text-[15px] text-muted">
              The same made-up statement in DocuNexa, read here with OCR and the built-in rules, before AI is
              turned on.
            </figcaption>
          </figure>
        </section>

        <section className="site-container pt-20 sm:pt-32">
          <h2 className="section-head font-display text-ink">Built around financial documents</h2>
          <table className="mt-10 w-full text-left">
            <thead className="hidden text-[15px] text-muted md:table-header-group">
              <tr>
                <th className="pb-3 font-medium">Document</th>
                <th className="pb-3 font-medium">What you can pull out</th>
                <th className="pb-3 text-right font-medium">How it works</th>
              </tr>
            </thead>
            <tbody className="border-b border-line">
              {documents.map((type) => (
                <tr
                  key={type.kind}
                  className="grid gap-1 border-t border-line py-6 md:table-row md:py-0 [&>*]:md:py-7"
                >
                  <th scope="row" className="font-display text-[22px] font-medium text-ink">
                    {type.kind}
                  </th>
                  <td className="text-[17px] text-ink-soft">{type.data}</td>
                  <td className="text-[17px] text-accent md:text-right">{type.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 max-w-[42rem] text-[16px] leading-[1.6] text-muted">
            PDF, scanned PDF, JPG, PNG, TIFF, iPhone photos, Word, Excel, CSV and more. Up to 10 files at a time,
            15&nbsp;MB each.
          </p>
        </section>

        <section className="site-container pb-24 pt-24 sm:pb-36 sm:pt-44">
          <h2 className="section-head max-w-[16ch] font-display text-ink">
            It tells you when it isn&apos;t sure
          </h2>
          <dl className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {checks.map((check) => (
              <div key={check.title} className="border-t border-signal pt-6 md:min-h-48">
                <dt className="font-display text-[clamp(1.4rem,0.8vw+1rem,1.65rem)] leading-tight text-ink">
                  {check.title}
                </dt>
                <dd className="mt-3 max-w-[24rem] text-[17px] leading-[1.6] text-ink-soft">
                  {check.body}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
