"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { SiteHeaderScroll } from "@/components/site-header-scroll";

const mainNav = [
  { label: "Product", href: "/product" },
  { label: "How it works", href: "/workflow" },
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
    <header className="bg-field text-white">
      <div className="mx-auto flex h-14 w-full max-w-[1180px] items-center justify-between gap-2 pl-4 pr-14 sm:h-16 sm:pl-8 sm:pr-16">
        <Logo tone="light" />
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
                  "focus-ring rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors",
                  active ? "bg-white/15 text-white" : "text-white/85 hover:bg-white/10 hover:text-white",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          {signedIn ? (
            <Button asChild variant="light" size="sm" className="h-9 px-3 text-[14px] sm:h-8">
              <Link href="/app">
                <span className="hidden sm:inline">Open workspace</span>
                <span className="sm:hidden">Open app</span> <ArrowUpRight />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="on-field" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild variant="light" size="sm" className="h-9 px-3 text-[14px] sm:h-8">
                <Link href="/signup">Create account</Link>
              </Button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="focus-ring inline-flex size-9 items-center justify-center rounded-md text-white/85 transition-colors hover:bg-white/10 hover:text-white md:hidden"
          >
            {menuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
          </button>
        </div>
      </div>
      {menuOpen ? (
        <nav id="site-mobile-nav" aria-label="Main" className="border-t border-white/20 md:hidden">
          <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-1 px-4 py-3 sm:px-8">
            {mainNav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "focus-ring rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                    active ? "bg-white/15 text-white" : "text-white/85 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {!signedIn ? (
              <Link
                href="/login"
                className="focus-ring rounded-md px-3 py-2.5 text-[15px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white sm:hidden"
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
    title: "DocuNexa",
    links: [
      { label: "Product", href: "/product" },
      { label: "How it works", href: "/workflow" },
      { label: "About", href: "/about" },
      { label: "Source code", href: "https://github.com/rritu-018/DocuNexa" },
    ],
  },
  {
    title: "Your data",
    links: [
      { label: "Privacy notice", href: "/privacy" },
      { label: "How files are protected", href: "/privacy#security" },
      { label: "Terms of service", href: "/terms" },
    ],
  },
  {
    title: "Your account",
    links: [
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/signup" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 py-12 sm:px-8 sm:py-16 md:grid-cols-[1.4fr_2fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-muted">
            Ask any document. See where the answer came from.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-8 min-[480px]:grid-cols-3">
          {footerGroups.map((group) => (
            <div key={group.title}>
              <h3 className="text-[15px] font-semibold text-ink">{group.title}</h3>
              <ul className="mt-3 space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="focus-ring rounded-sm text-[15px] text-muted transition-colors hover:text-ink"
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
      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-2 px-4 py-5 text-[14px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {new Date().getFullYear()} DocuNexa</p>
          <p>
            DocuNexa holds no SOC 2, ISO or GDPR certification.{" "}
            <Link
              href="/privacy#compliance"
              className="underline decoration-line-strong underline-offset-2 hover:text-ink"
            >
              What that means
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
