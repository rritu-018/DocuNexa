import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/feedback";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: {
    default: "DocuNexa: ask any document, see where the answer came from",
    template: "%s | DocuNexa",
  },
  description:
    "Upload any file and say what you want to know. DocuNexa reads it, answers with the line each answer came from, and lets you check and export the result.",
  applicationName: "DocuNexa",
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6fd" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1330" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');var d=t==='dark'||(t===null&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <TooltipProvider>
          <a
            href="#main-content"
            className="sr-only z-[60] rounded-md bg-brand px-3 py-2 text-[14px] font-medium text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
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
