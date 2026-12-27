"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SiteHeaderScroll } from "@/components/site-header-scroll";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex size-8 items-center justify-center rounded-[9px] bg-forest text-[#f4eddc]",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M7 4.75h7.2L18 8.6v10.65H7z" strokeLinejoin="round" />
        <path d="M14.2 4.75V8.6H18" strokeLinejoin="round" />
        <path d="M9.6 12.2h5.6M9.6 15h4" strokeLinecap="round" opacity="0.7" />
        <path d="M5 7.2v12h9.2" strokeLinecap="round" opacity="0.45" />
      </svg>
    </span>
  );
}

export function Logo({
  href = "/",
  className,
  tone = "ink",
  showTag = false,
}: {
  href?: string;
  className?: string;
  tone?: "ink" | "light";
  showTag?: boolean;
}) {
  return (
    <Link href={href} className={cn("focus-ring group inline-flex items-center gap-2.5 rounded-md", className)}>
      <LogoMark />
      <span
        className={cn(
          "truncate font-display text-[17px] font-semibold leading-none tracking-[-0.035em] sm:text-[20px]",
          tone === "light" ? "text-[#f4eddc]" : "text-ink",
        )}
      >
        PaperTrail
      </span>
      {showTag ? (
        <span
          className={cn(
            "ml-1 hidden rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] sm:inline",
            tone === "light"
              ? "border-white/20 text-ink-soft"
              : "border-line-strong text-muted",
          )}
        >
          Document ops
        </span>
      ) : null}
    </Link>
  );
}

const mainNav = [
  { label: "Home", href: "/" },
  { label: "Product", href: "/product" },
  { label: "Workflow", href: "/workflow" },
  { label: "About", href: "/about" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({ signedIn = false }: { signedIn?: boolean }) {
  const pathname = usePathname();
  const [menuState, setMenuState] = React.useState<{ pathname: string; open: boolean }>({
    pathname,
    open: false,
  });
  // Navigating closes the menu (derived during render, no effect needed).
  const menuOpen = menuState.pathname === pathname ? menuState.open : false;
  const setMenuOpen = (updater: (open: boolean) => boolean) =>
    setMenuState((state) => ({ pathname, open: updater(state.pathname === pathname ? state.open : false) }));
  return (
    <SiteHeaderScroll>
    <header
      className="border-b border-line bg-paper"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1180px] items-center justify-between gap-2 pl-4 pr-14 sm:h-16 sm:pl-8 sm:pr-16">
        <Logo showTag />
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label="Main"
        >
          {mainNav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-ring rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                  active ? "bg-paper-deep text-ink" : "text-ink-soft hover:bg-paper-deep hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          {signedIn ? (
            <Button asChild size="sm" className="h-9 px-3 text-[13px] sm:h-8">
              <Link href="/app">
                <span className="hidden sm:inline">Open workspace</span>
                <span className="sm:hidden">Open app</span> <ArrowUpRight />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm" className="h-9 px-3 text-[13px] sm:h-8">
                <Link href="/signup">Start free</Link>
              </Button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="focus-ring inline-flex size-9 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink md:hidden"
          >
            {menuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
          </button>
        </div>
      </div>
      {menuOpen ? (
        <nav id="site-mobile-nav" aria-label="Main" className="border-t border-line bg-paper md:hidden">
          <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-1 px-4 py-3 sm:px-8">
            {mainNav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "focus-ring rounded-md px-3 py-2.5 text-[14px] font-medium transition-colors",
                    active ? "bg-paper-deep text-ink" : "text-ink-soft hover:bg-paper-deep hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {!signedIn ? (
              <Link
                href="/login"
                className="focus-ring rounded-md px-3 py-2.5 text-[14px] font-medium text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink sm:hidden"
              >
                Sign in
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
    </SiteHeaderScroll>
  );
}

const footerGroups = [
  {
    title: "Product",
    links: [
      { label: "Product", href: "/product" },
      { label: "Workflow", href: "/workflow" },
      { label: "About", href: "/about" },
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/signup" },
    ],
  },
  {
    title: "Trust",
    links: [
      { label: "Privacy notice", href: "/privacy" },
      { label: "Terms of service", href: "/terms" },
      { label: "Security model", href: "/privacy#security" },
      { label: "Data handling", href: "/privacy#data" },
    ],
  },
  {
    title: "For teams",
    links: [
      { label: "Workspace settings", href: "/app/settings" },
      { label: "Members", href: "/app/settings/members" },
      { label: "Exports", href: "/app/exports" },
      { label: "Activity log", href: "/app/activity" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 py-10 sm:px-8 sm:py-14 md:grid-cols-[1.4fr_2fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-muted">
            A review-first document desk for invoices, receipts and credit notes. Extracted values stay
            traceable, human corrections stay put, and exports are approved-only by default (an
            explicit toggle can include unapproved records).
          </p>
          <p className="mt-6 text-[11px] uppercase tracking-[0.16em] text-muted/80">
            Built as a self-hostable reference implementation
          </p>
        </div>
        <div className="grid grid-cols-1 gap-8 min-[480px]:grid-cols-2 sm:grid-cols-3">
          {footerGroups.map((group) => (
            <div key={group.title}>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                {group.title}
              </h3>
              <ul className="mt-3 space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="focus-ring rounded-sm text-[13px] text-muted transition-colors hover:text-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-line/80">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-2 px-5 py-5 text-[11.5px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {new Date().getFullYear()} PaperTrail. Demo data is fictional.</p>
          <p>
            No SOC 2, ISO or GDPR certification is claimed.{" "}
            <Link href="/privacy#compliance" className="underline decoration-line-strong underline-offset-2 hover:text-ink">
              Read the honest version
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}