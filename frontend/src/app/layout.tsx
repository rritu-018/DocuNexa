import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "@fontsource-variable/wix-madefor-display";
import "@fontsource-variable/wix-madefor-text";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/feedback";
import { SessionHint } from "@/components/session-hint";
import { SiteAnalytics } from "@/components/site-analytics";
import { BEFORE_PAINT } from "@/lib/session-hint";
import { ANALYTICS_ENABLED, SITE_URL } from "@/lib/site";
import { SpeedInsights } from "@vercel/speed-insights/next";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "DocuNexa: your documents, minus the retyping",
    template: "%s | DocuNexa",
  },
  description:
    "Upload a document, say what you need, and get it back in the format you want. OCR reads scans and photos, and AI finds the data you ask for.",
  applicationName: "DocuNexa",
  // The picture is opengraph-image.jpg in this folder.
  openGraph: { type: "website", siteName: "DocuNexa", url: "./" },
  twitter: { card: "summary_large_image" },
  // Tab icons are icon.svg, favicon.ico and apple-icon.png in this folder; Next.js
  // versions their addresses, so browsers fetch them again when they change.
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0e1015",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: BEFORE_PAINT,
          }}
        />
      </head>
      <body>
        <TooltipProvider>
          <a
            href="#main-content"
            className="sr-only z-[60] rounded-md bg-brand px-3 py-2 text-[14px] font-medium text-brand-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
          >
            Skip to content
          </a>
          <SessionHint />
          {children}
          {/* The counting script only exists on Vercel. */}
          {ANALYTICS_ENABLED ? <SiteAnalytics /> : null}
          <SpeedInsights />
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: "var(--surface)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                borderRadius: "10px",
                boxShadow: "var(--shadow-lift)",
                fontSize: "13px",
              },
            }}
          />
        </TooltipProvider>
      </body>
    </html>
  );
}
