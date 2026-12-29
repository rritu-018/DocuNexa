import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "@fontsource-variable/wix-madefor-display";
import "@fontsource-variable/wix-madefor-text";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/feedback";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  metadataBase: new URL("https://docunexa.io"),
  title: {
    default: "DocuNexa: financial data, out of any document",
    template: "%s | DocuNexa",
  },
  description:
    "Data extraction for finance teams. OCR reads invoices, receipts and EMI statements, AI extracts the fields you name, and you get values, lists, tables or a spreadsheet.",
  applicationName: "DocuNexa",
  robots: { index: false, follow: false },
  // The picture is opengraph-image.jpg in this folder.
  openGraph: { type: "website", siteName: "DocuNexa", url: "./" },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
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
            __html: `(function(){try{if(location.pathname.indexOf('/app')===0&&localStorage.getItem('theme')==='light')document.documentElement.classList.remove('dark');}catch(e){}})();`,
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
          <ThemeToggle className="focus-ring fixed right-[max(1rem,env(safe-area-inset-right))] top-[max(0.5rem,env(safe-area-inset-top))] z-50 inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink sm:top-4 sm:size-auto sm:px-3 sm:py-2" />
          {children}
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
