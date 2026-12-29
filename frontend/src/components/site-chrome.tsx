"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { SiteHeaderScroll } from "@/components/site-header-scroll";
import { ThemeToggle } from "@/components/theme-toggle";

const mainNav = [
  { label: "Product", href: "/product" },
  { label: "How it works", href: "/workflow" },
  { label: "About", href: "/about" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({
  overPhoto = false,
}: {
  /** The bar starts clear, in dark ink, over the photograph on the home page. */
  overPhoto?: boolean;
}) {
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
      className={cn(
        "text-ink",
        menuOpen ? "border-b border-line bg-paper shadow-lift" : "bg-paper/90 backdrop-blur-md",
        overPhoto &&
          !menuOpen &&
          "group-data-[at-top=true]/bar:bg-transparent group-data-[at-top=true]/bar:text-day-ink group-data-[at-top=true]/bar:backdrop-blur-none group-data-[at-top=true]/bar:[--focus:var(--day-ink)] group-data-[at-top=true]/bar:[--logo-cell:var(--logo-day)]",
      )}
    >
      <div className="site-container flex h-18 items-center gap-2 lg:gap-8">
        <Logo tone="inherit" className="max-[371px]:[&>span]:sr-only" />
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
                  "focus-ring whitespace-nowrap rounded-full px-3 py-2 text-[15px] font-medium transition-colors",
                  active ? "bg-current/10" : "hover:bg-current/10",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Button asChild className="hidden h-11 px-4 text-[15px] sm:px-5 signed-in:inline-flex">
            <Link href="/app">
              <span className="hidden sm:inline">Open workspace</span>
              <span className="sm:hidden">Open app</span>
            </Link>
          </Button>
          <Link
            href="/login"
            className="focus-ring hidden whitespace-nowrap rounded-full px-4 py-2.5 text-[15px] font-medium transition-colors hover:bg-current/10 sm:block signed-in:hidden"
          >
            Sign in
          </Link>
          <Button asChild className="h-11 px-4 text-[15px] sm:px-5 signed-in:hidden">
            <Link href="/signup">
              <span className="hidden sm:inline">Create account</span>
              <span className="sm:hidden">Sign up</span>
            </Link>
          </Button>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="focus-ring inline-flex size-10 items-center justify-center rounded-full transition-colors hover:bg-current/10 sm:size-11 md:hidden"
          >
            {menuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
          </button>
          <ThemeToggle className="size-10 sm:size-11 transition-colors hover:bg-current/10" />
        </div>
      </div>
      {menuOpen ? (
        <nav id="site-mobile-nav" aria-label="Main" className="border-t border-line md:hidden">
          <div className="site-container flex flex-col gap-1 py-3">
            {mainNav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "focus-ring rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                    active ? "bg-current/10" : "hover:bg-current/10",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/login"
              className="focus-ring rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors hover:bg-current/10 sm:hidden signed-in:hidden"
            >
              Sign in
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
    </SiteHeaderScroll>
  );
}

const footerLinks = [
  { label: "Product", href: "/product" },
  { label: "How it works", href: "/workflow" },
  { label: "About", href: "/about" },
  { label: "Source code", href: "https://github.com/rritu-018/DocuNexa" },
  { label: "Privacy", href: "/privacy" },
  { label: "File security", href: "/privacy#security" },
  { label: "Terms", href: "/terms" },
] as const;

const footerLinkClass =
  "focus-ring inline-block whitespace-nowrap rounded-sm py-2 text-ink-soft transition-colors hover:text-ink";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="site-container pb-10 pt-16 sm:pt-24">
        <p className="hero-head max-w-[15ch] font-display text-ink">
          There’s a spreadsheet in that scan.
        </p>
        <ul className="mt-14 flex flex-wrap gap-x-7 gap-y-1 border-t border-line pt-6 text-[15px]">
          {footerLinks.map((link) => (
            <li key={link.label}>
              <Link
                href={link.href}
                className={footerLinkClass}
              >
                {link.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/login" className={cn(footerLinkClass, "signed-in:hidden")}>
              Sign in
            </Link>
            <Link href="/app" className={cn(footerLinkClass, "hidden signed-in:inline-block")}>
              Open workspace
            </Link>
          </li>
        </ul>
        <div className="mt-6 flex flex-col gap-2 text-[14px] text-muted lg:flex-row lg:justify-between">
          <p>
            © {new Date().getFullYear()} DocuNexa. It holds no SOC 2, ISO or GDPR certification.{" "}
            <Link href="/privacy#compliance" className="underline underline-offset-2 hover:text-ink">
              What that means
            </Link>
          </p>
          <p data-credits>
            Photograph:{" "}
            <a
              href="https://commons.wikimedia.org/wiki/File:Vallee-brouillard.jpg"
              className="underline underline-offset-2 hover:text-ink"
            >
              Thomas Bresson
            </a>
            ,{" "}
            <a
              href="https://creativecommons.org/licenses/by/3.0/"
              className="underline underline-offset-2 hover:text-ink"
            >
              CC BY 3.0
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
