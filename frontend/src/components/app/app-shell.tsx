"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import type { MeResponse } from "@/lib/api/types";
import { markSignedIn } from "@/lib/session-hint";
import { toggleSidebar, useSidebarCollapsed } from "@/lib/sidebar";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/feedback";
import { AccountMenu } from "./account-menu";
import { DropAnywhere } from "./drop-anywhere";
import {
  DocumentsGlyph,
  ExportsGlyph,
  OverviewGlyph,
  ReviewGlyph,
  SettingsGlyph,
  type GlyphIcon,
} from "./glyphs";
import { SearchBox } from "./search-box";
import { SessionProvider, useSession } from "./session-provider";

interface QueueCounts {
  pending_review: number;
  pending_duplicates: number;
}

interface NavEntry {
  label: string;
  href: string;
  icon: GlyphIcon;
  /** The pages that belong to it. */
  covers: RegExp;
}

const HOME: NavEntry = { label: "Home", href: "/app", icon: OverviewGlyph, covers: /^\/app$/ };
const DOCUMENTS: NavEntry = {
  label: "Documents",
  href: "/app/documents",
  icon: DocumentsGlyph,
  covers: /^\/app\/documents(?!\/upload)/,
};
const REVIEW: NavEntry = { label: "Review", href: "/app/review", icon: ReviewGlyph, covers: /^\/app\/(review|duplicates)/ };
const EXPORT: NavEntry = { label: "Export", href: "/app/exports", icon: ExportsGlyph, covers: /^\/app\/exports/ };
const SETTINGS: NavEntry = {
  label: "Settings",
  href: "/app/settings",
  icon: SettingsGlyph,
  covers: /^\/app\/(settings|activity)/,
};

const UPLOAD = "/app/documents/upload";
const DOCUMENT_PAGE = /^\/app\/documents\/(?!upload)/;

export function AppShell({
  session,
  counts,
  children,
}: {
  session: MeResponse;
  counts: QueueCounts;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const waiting = counts.pending_review + counts.pending_duplicates;
  const home = pathname === HOME.href;
  const onDocument = DOCUMENT_PAGE.test(pathname) || REVIEW.covers.test(pathname);

  useEffect(() => markSignedIn(true), []);

  return (
    <SessionProvider session={session}>
      <div data-app className="min-h-screen bg-paper">
        <Sidebar waiting={waiting} />
        <div className="relative transition-[padding] duration-200 ease-out motion-reduce:transition-none lg:pl-(--sidebar-width)">
          <Topbar overPhoto={home} />
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              "outline-none",
              home && "pb-28 lg:pb-16",
              // The file and its data sit side by side there and fill the window.
              onDocument && "mx-auto w-full max-w-[1720px] px-4 pb-16 pt-3 sm:px-6 lg:pb-0 xl:px-5 xl:pt-0",
              !home && !onDocument && "mx-auto w-full max-w-[1160px] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-16 lg:pt-6",
            )}
          >
            {/* The workspace is part of the key, so a form filled in for one
                workspace cannot be saved into another after switching. */}
            <div key={`${session.active_workspace_id}:${pathname}`}>{children}</div>
          </main>
        </div>
        <TabBar waiting={waiting} />
        <DropAnywhere />
      </div>
    </SessionProvider>
  );
}

function NavItem({ item, count = 0, collapsed }: { item: NavEntry; count?: number; collapsed: boolean }) {
  const active = item.covers.test(usePathname());
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-ring side-link relative flex h-11 items-center gap-3.5 rounded-lg px-3 text-[15px] transition-colors collapsed:justify-center collapsed:px-0",
        active ? "font-semibold" : "font-medium text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
      )}
    >
      <item.icon className={cn("size-5 collapsed:size-[22px]", !active && "text-muted")} />
      <span className="flex-1 whitespace-nowrap collapsed:sr-only">{item.label}</span>
      {count > 0 ? (
        <span className="numeric min-w-6 rounded-md bg-warning-fill px-1.5 text-center text-[13px] font-bold leading-5.5 text-day-ink collapsed:absolute collapsed:right-0 collapsed:top-0 collapsed:min-w-4.5 collapsed:px-1 collapsed:text-[11px] collapsed:leading-4.5">
          {count}
          <span className="sr-only"> waiting</span>
        </span>
      ) : null}
    </Link>
  );
  return (
    <li>
      {collapsed ? (
        <Tooltip content={item.label} side="right">
          {link}
        </Tooltip>
      ) : (
        link
      )}
    </li>
  );
}

function Sidebar({ waiting }: { waiting: number }) {
  const collapsed = useSidebarCollapsed();
  return (
    <aside className="app-sidebar fixed inset-y-0 left-0 z-40 hidden w-(--sidebar-width) flex-col bg-sidebar px-3 pb-3 transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex">
      <div className="flex h-18 shrink-0 items-center px-3 collapsed:justify-center collapsed:px-0">
        <Logo href="/app" className="collapsed:[&>span]:sr-only collapsed:[&>svg]:h-8" />
      </div>
      <Button asChild className="mb-5 h-11 text-[15px] collapsed:px-0">
        <Link href={UPLOAD} aria-label="Upload documents" title={collapsed ? "Upload" : undefined}>
          <Plus /> <span className="collapsed:hidden">Upload</span>
        </Link>
      </Button>
      <nav aria-label="Workspace" className="scrollbar-thin flex flex-1 flex-col overflow-y-auto overflow-x-hidden">
        <ul className="space-y-1">
          <NavItem item={HOME} collapsed={collapsed} />
          <NavItem item={DOCUMENTS} collapsed={collapsed} />
          <NavItem item={REVIEW} count={waiting} collapsed={collapsed} />
          <NavItem item={EXPORT} collapsed={collapsed} />
        </ul>
        <ul className="mt-auto pb-3 pt-6">
          <NavItem item={SETTINGS} collapsed={collapsed} />
        </ul>
      </nav>
      <AccountMenu />
    </aside>
  );
}

/** Phones and tablets: the same five places, under the thumb. */
function TabBar({ waiting }: { waiting: number }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Workspace"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {[HOME, DOCUMENTS, REVIEW, EXPORT, SETTINGS].map((item) => {
          const active = item.covers.test(pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-ring side-tab relative flex h-16 flex-col items-center justify-center gap-1 text-[11.5px] font-medium",
                  active ? "text-ink" : "text-muted",
                )}
              >
                <item.icon className="size-[22px]" />
                {item.label}
                {item === REVIEW && waiting > 0 ? (
                  <span className="numeric absolute left-1/2 top-1.5 ml-1.5 min-w-4.5 rounded-md bg-warning-fill px-1 text-center text-[11px] font-bold leading-4.5 text-day-ink">
                    {waiting}
                    <span className="sr-only"> waiting</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Topbar({ overPhoto }: { overPhoto: boolean }) {
  const session = useSession();
  const collapsed = useSidebarCollapsed();
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];

  // It leaves when scrolling down and is back on the way up.
  useEffect(() => {
    let frame = 0;
    function onScroll() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const scrollY = window.scrollY;
        setVisible(scrollY <= 64 || scrollY < lastScrollY.current);
        lastScrollY.current = scrollY;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <header
      data-topbar="app"
      onFocus={() => setVisible(true)}
      className={cn(
        "z-30 flex h-16 items-center gap-2 px-4 sm:px-6 lg:px-5",
        overPhoto
          ? "on-dusk absolute inset-x-0 top-0 lg:left-(--sidebar-width)"
          : "sticky top-0 bg-paper transition-transform duration-300 ease-out motion-reduce:transition-none",
        !overPhoto && !visible && "-translate-y-full",
      )}
    >
      <button
        type="button"
        onClick={toggleSidebar}
        className="focus-ring hidden rounded-lg p-2 text-muted transition-colors hover:bg-ink/[0.07] hover:text-ink lg:block"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <PanelLeftOpen className="size-4.5" /> : <PanelLeftClose className="size-4.5" />}
      </button>
      <SearchBox />
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {active?.is_demo ? (
          <p className="mr-1 hidden text-[13.5px] text-ink-soft md:block">
            Demo with made-up data.{" "}
            <Link href="/signup" className="font-semibold text-ink underline underline-offset-4">
              Create your own
            </Link>
          </p>
        ) : null}
        <ThemeToggle className="size-9 rounded-lg text-muted transition-colors hover:bg-ink/[0.07] hover:text-ink" />
        <Button asChild size="icon" className="lg:hidden">
          <Link href={UPLOAD} aria-label="Upload documents">
            <Plus />
          </Link>
        </Button>
        <div className="ml-1 lg:hidden">
          <AccountMenu compact />
        </div>
      </div>
    </header>
  );
}
