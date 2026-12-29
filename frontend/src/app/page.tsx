import Image from "next/image";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DemoButton } from "@/components/marketing/demo-button";
import { ExtractExample } from "@/components/marketing/extract-example";
import { Button } from "@/components/ui/button";

/** Tesseract's own output for public/sample-scan.webp. */
const OCR_TEXT = [
  "Orchard Lane Foods",
  "Unit 7, Mill Road, Leeds",
  "Delivery note",
  "Number: DN-3318",
  "Date: 12 March 2027",
  "Delivered to: Example Kitchen",
  "Olive oil, 5 L 6 41.50 249.00",
  "Plain flour, 16 kg 4 18.20 72.80",
  "Sea salt, 1 kg 12 2.10 25.20",
  "Tinned tomatoes, case 10 14.75 147.50",
  "Basmati rice, 10 kg 3 22.40 67.20",
  "Total: GBP 561.70",
] as const;

const fileTypes = [
  { kind: "Scans and photos", formats: "Scanned PDF, JPG, PNG, WebP, TIFF, BMP, GIF", how: "OCR reads the page" },
  { kind: "PDFs with text", formats: "PDF", how: "Text read directly" },
  { kind: "Office files", formats: "Word, Excel, PowerPoint, OpenDocument", how: "Text read directly" },
  { kind: "Text and data", formats: "TXT, CSV, JSON, XML, HTML, Markdown", how: "Text read directly" },
] as const;

const checks = [
  {
    title: "Not in the file? It says so",
    body: "A missing answer stays empty and is flagged. It is never filled with a guess.",
  },
  {
    title: "Numbers get added up",
    body: "On invoices, receipts and orders, totals, tax and dates are checked before you approve.",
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
              <h1 className="hero-head max-w-[11ch] font-display text-day-ink">
                The data you need, from any document
              </h1>
              <p className="lead mt-6 max-w-[27rem] font-medium text-day-soft">
                Say what you want. OCR reads the file and AI extracts it.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg" variant="on-photo">
                  <Link href="/workflow">See how it works</Link>
                </Button>
                <DemoButton variant="on-photo" label="Open a demo workspace" />
              </div>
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
              A scan is only a photo of words. This is what DocuNexa&apos;s OCR read from this one.
            </p>
          </div>
          <div className="mt-12 grid gap-8 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl bg-well px-6 pt-8 sm:px-14 sm:pt-12">
              <Image
                src="/sample-scan.webp"
                alt="A scanned delivery note listing five foods with quantities, prices and a total of GBP 561.70"
                width={1100}
                height={1274}
                className="h-auto w-full rounded-t-md shadow-lift"
              />
            </div>
            <ul className="numeric flex flex-col justify-between divide-y divide-line border-y border-line text-[17px] text-ink-soft">
              {OCR_TEXT.map((line) => (
                <li key={line} className="flex flex-1 items-center py-2.5">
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
            One value, a list or a full table. Your file stays beside the result, so checking takes
            a glance.
          </p>
          <figure className="mt-12">
            <Image
              src="/product-screen.webp"
              alt="A delivery note open in DocuNexa, with the request and the extracted values beside the file"
              width={1440}
              height={900}
              className="h-auto w-full rounded-2xl shadow-lift outline-1 -outline-offset-1 outline-light/10"
            />
            <figcaption className="mt-4 text-[15px] text-muted">
              The same scan in DocuNexa, read here with OCR and the built-in rules, before AI is
              turned on.
            </figcaption>
          </figure>
        </section>

        <section className="site-container pt-20 sm:pt-32">
          <h2 className="section-head font-display text-ink">Bring almost any file</h2>
          <table className="mt-10 w-full text-left">
            <thead className="hidden text-[15px] text-muted md:table-header-group">
              <tr>
                <th className="pb-3 font-medium">Kind of file</th>
                <th className="pb-3 font-medium">Formats</th>
                <th className="pb-3 text-right font-medium">How it is read</th>
              </tr>
            </thead>
            <tbody className="border-b border-line">
              {fileTypes.map((type) => (
                <tr
                  key={type.kind}
                  className="grid gap-1 border-t border-line py-6 md:table-row md:py-0 [&>*]:md:py-7"
                >
                  <th scope="row" className="font-display text-[22px] font-medium text-ink">
                    {type.kind}
                  </th>
                  <td className="text-[17px] text-ink-soft">{type.formats}</td>
                  <td className="text-[17px] text-accent md:text-right">{type.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 max-w-[42rem] text-[16px] leading-[1.6] text-muted">
            Up to 10 files at a time, 15 MB each. Old .doc and .xls files and HEIC photos need
            converting first, and DocuNexa tells you how.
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
