"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  Check,
  ChevronsUpDown,
  CircleHelp,
  CreditCard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { MeResponse } from "@/lib/api/types";
import { markSignedIn } from "@/lib/session-hint";
import { toggleSidebar, useSidebarCollapsed } from "@/lib/sidebar";
import { cn, initials } from "@/lib/utils";
import { Logo, LogoMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/feedback";
import { Input, Label } from "@/components/ui/input";
import {
  ActivityGlyph,
  BillingGlyph,
  DocumentsGlyph,
  DuplicatesGlyph,
  ExportsGlyph,
  MembersGlyph,
  OverviewGlyph,
  ReviewGlyph,
  SettingsGlyph,
  type GlyphIcon,
} from "./glyphs";
import { SessionProvider, useSession } from "./session-provider";

interface QueueCounts {
  pending_review: number;
  pending_duplicates: number;
}

const primaryNav = [
  { label: "Overview", href: "/app", icon: OverviewGlyph, exact: true },
  { label: "Documents", href: "/app/documents", icon: DocumentsGlyph },
  { label: "Review", href: "/app/review", icon: ReviewGlyph, countKey: "pending_review" as const },
  { label: "Duplicates", href: "/app/duplicates", icon: DuplicatesGlyph, countKey: "pending_duplicates" as const },
  { label: "Exports", href: "/app/exports", icon: ExportsGlyph },
  { label: "Activity", href: "/app/activity", icon: ActivityGlyph },
];

const manageNav = [
  { label: "Settings", href: "/app/settings", icon: SettingsGlyph, exact: true },
  { label: "Members", href: "/app/settings/members", icon: MembersGlyph },
  { label: "Plan & billing", href: "/app/settings/billing", icon: BillingGlyph },
];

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
  const collapsed = useSidebarCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [topbarVisible, setTopbarVisible] = useState(true);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);
  const pathname = usePathname();

  useEffect(() => markSignedIn(true), []);

  useEffect(() => {
    function onScroll() {
      if (ticking.current) return;
      ticking.current = true;
      window.requestAnimationFrame(() => {
        const scrollY = window.scrollY;
        const next = scrollY <= 64 || scrollY < lastScrollY.current;
        lastScrollY.current = scrollY;
        setTopbarVisible(next);
        ticking.current = false;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // Scrolling up (or reaching the top) always brings the bar back, which
  // also covers arriving on a new page, since Next scrolls to the top there.
  void pathname;

  return (
    <SessionProvider session={session}>
      <div data-app className="min-h-screen bg-paper">
        <aside className="fixed inset-y-0 left-0 z-40 app-sidebar hidden w-(--sidebar-width) flex-col border-r border-line bg-sidebar text-ink/75 transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex">
          <SidebarContent counts={counts} collapsed={collapsed} />
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-veil backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            />
            <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-sidebar text-ink/75 shadow-lift">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-3 rounded p-2 text-muted hover:bg-ink/10 hover:text-ink"
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
              <SidebarContent counts={counts} onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        ) : null}

        <div className="transition-[padding] duration-200 ease-out motion-reduce:transition-none lg:pl-(--sidebar-width)">
          <Topbar
            onOpenMenu={() => setMobileOpen(true)}
            onInteract={() => setTopbarVisible(true)}
            visible={topbarVisible}
          />
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              "mx-auto w-full px-4 pb-16 pt-4 outline-none sm:px-6 lg:px-8 lg:pt-6",
              // The file and its data sit side by side there, so they get the full width.
              DOCUMENT_PAGE.test(pathname) ? "max-w-[1600px]" : "max-w-[1240px]",
            )}
          >
            {/* The workspace is part of the key, so a form filled in for one
                workspace cannot be saved into another after switching. */}
            <div key={`${session.active_workspace_id}:${pathname}`}>{children}</div>
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}

interface NavEntry {
  label: string;
  href: string;
  icon: GlyphIcon;
  exact?: boolean;
}

function NavItem({
  item,
  count = 0,
  collapsed,
  onNavigate,
}: {
  item: NavEntry;
  count?: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-ring side-link relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[14px] transition-colors collapsed:h-11 collapsed:justify-center collapsed:px-0",
        active ? "font-semibold" : "font-medium text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
      )}
    >
      <item.icon className={cn("size-[18px] collapsed:size-[21px]", !active && "text-muted")} />
      <span className="flex-1 whitespace-nowrap collapsed:sr-only">{item.label}</span>
      {count > 0 ? (
        <span className="numeric text-[13px] font-semibold text-warning collapsed:absolute collapsed:right-0.5 collapsed:top-0.5 collapsed:min-w-4 collapsed:rounded-full collapsed:bg-warning-fill collapsed:px-1 collapsed:text-center collapsed:text-[11px] collapsed:text-day-ink">
          {count}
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

function SidebarContent({
  counts,
  collapsed = false,
  onNavigate,
}: {
  counts: QueueCounts;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div className="flex h-14 shrink-0 items-center px-5 collapsed:justify-center collapsed:px-0">
        <Logo
          href="/app"
          className="gap-2.5 [&>span]:text-[19px] [&>svg]:h-[22px] collapsed:[&>span]:sr-only collapsed:[&>svg]:h-8"
        />
      </div>
      <div className="px-3 pb-3 pt-1">
        <WorkspaceSwitcher />
      </div>

      <nav
        className="scrollbar-thin flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 pb-4 pt-1"
        aria-label="Workspace"
      >
        <ul className="space-y-0.5">
          {primaryNav.map((item) => (
            <NavItem
              key={item.href}
              item={item}
              count={item.countKey ? counts[item.countKey] : 0}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
        <ul className="mt-auto space-y-0.5 pt-6" aria-label="Manage this workspace">
          {manageNav.map((item) => (
            <NavItem key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </ul>
      </nav>
      {onNavigate ? <DemoNote onNavigate={onNavigate} /> : null}
    </>
  );
}

/** On phones the top bar has no room for this, so the menu carries it. */
function DemoNote({ onNavigate }: { onNavigate: () => void }) {
  const session = useSession();
  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];
  if (!active?.is_demo) return null;
  return (
    <p className="border-t border-line px-5 py-4 text-[13px] leading-relaxed text-muted md:hidden">
      Everything in this demo is fictional.{" "}
      <Link href="/signup" onClick={onNavigate} className="font-medium text-accent hover:underline">
        Create your own workspace
      </Link>
    </p>
  );
}

function WorkspaceSwitcher() {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];

  /** A document belongs to one workspace, so its page is not found in another. */
  function leaveDocument() {
    if (DOCUMENT_PAGE.test(pathname)) router.push("/app/documents");
  }

  async function switchWorkspace(workspaceId: string) {
    if (workspaceId === active?.workspace_id) return;
    setSwitching(true);
    try {
      await api.post("/api/v1/auth/active-workspace", { workspace_id: workspaceId });
      leaveDocument();
      router.refresh();
      toast.success("Workspace switched");
    } catch (error) {
      toast.error("Could not switch workspace", { description: errorMessage(error) });
    } finally {
      setSwitching(false);
    }
  }

  async function createWorkspace(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const response = await api.post<{ workspace_id: string }>("/api/v1/workspaces", {
        name: name.trim(),
      });
      await api.post("/api/v1/auth/active-workspace", { workspace_id: response.workspace_id });
      toast.success("Workspace created");
      setCreateOpen(false);
      setName("");
      leaveDocument();
      router.refresh();
    } catch (error) {
      toast.error("Could not create workspace", { description: errorMessage(error) });
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="focus-ring flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-ink/[0.06] data-[state=open]:bg-ink/[0.06] collapsed:justify-center collapsed:p-0"
            title={active?.workspace_name}
            disabled={switching}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent/15 text-[11.5px] font-semibold text-accent collapsed:size-9 collapsed:text-[13px]">
              {initials(active?.workspace_name ?? "Workspace")}
            </span>
            <span className="min-w-0 flex-1 collapsed:sr-only">
              <span className="block truncate text-[13px] font-medium text-ink">
                {active?.workspace_name ?? "No workspace"}
              </span>
              <span className="block text-[12px] capitalize text-muted">
                {active?.role ?? "member"}{active?.is_demo ? ", demo" : ""}
              </span>
            </span>
            <ChevronsUpDown className="size-3 shrink-0 text-muted collapsed:hidden" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="start" className="w-[232px]">
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {session.memberships.map((membership) => (
            <DropdownMenuItem
              key={membership.workspace_id}
              onSelect={() => switchWorkspace(membership.workspace_id)}
              className="justify-between"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Building2 className="size-3.5 shrink-0 text-muted" />
                <span className="truncate">{membership.workspace_name}</span>
              </span>
              {membership.workspace_id === active?.workspace_id ? (
                <Check className="size-3.5 text-accent" />
              ) : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
            <Plus className="size-3.5" /> New workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a workspace</DialogTitle>
            <DialogDescription>
              Workspaces are isolated. Documents, members and exports never cross between them.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createWorkspace} className="space-y-4">
            <div>
              <Label htmlFor="workspace-name">Workspace name</Label>
              <Input
                id="workspace-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Harbour Row Studio"
                maxLength={120}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creating} disabled={!name.trim()}>
                Create workspace
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Topbar({
  onOpenMenu,
  onInteract,
  visible,
}: {
  onOpenMenu: () => void;
  onInteract: () => void;
  visible: boolean;
}) {
  const session = useSession();
  const router = useRouter();
  const collapsed = useSidebarCollapsed();
  const [signingOut, setSigningOut] = useState(false);
  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];

  async function signOut() {
    setSigningOut(true);
    try {
      await api.post("/api/v1/auth/logout");
      markSignedIn(false);
      router.push("/login");
      router.refresh();
    } catch (error) {
      toast.error("Could not sign out", { description: errorMessage(error) });
      setSigningOut(false);
    }
  }

  return (
    <header
      data-topbar="app"
      onFocus={onInteract}
      onPointerEnter={onInteract}
      className={cn(
        "sticky top-0 z-30 bg-paper transition-transform duration-300 ease-out motion-reduce:transition-none",
        !visible && "-translate-y-full",
      )}
    >
      <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-6 lg:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMenu}
            className="focus-ring rounded-md p-2 text-ink-soft hover:bg-paper-deep lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="size-4.5" />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            className="focus-ring hidden rounded-md p-2 text-muted transition-colors hover:bg-paper-deep hover:text-ink lg:block"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-4.5" /> : <PanelLeftClose className="size-4.5" />}
          </button>
          <span className="sm:hidden">
            <LogoMark />
          </span>
          {active?.is_demo ? (
            <p className="flex min-w-0 items-center gap-2.5 text-[13px] text-muted">
              <Badge variant="accent">
                Demo data
              </Badge>
              <span className="hidden truncate xl:inline">Everything here is fictional.</span>
              <Link
                href="/signup"
                className="hidden shrink-0 font-medium text-accent underline-offset-4 hover:underline md:inline"
              >
                Create your own workspace
              </Link>
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/privacy#security"
            className="focus-ring hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors hover:bg-paper-deep hover:text-ink sm:flex"
          >
            <CircleHelp className="size-3.5" /> Help
          </Link>
          <ThemeToggle className="size-9 text-muted transition-colors hover:bg-paper-deep hover:text-ink" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="focus-ring flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-paper-deep"
                aria-label="Account menu"
              >
                <Avatar name={session.user.display_name} size="sm" />
                <span className="hidden max-w-[120px] truncate text-[13.5px] font-medium text-ink-soft sm:block">
                  {session.user.display_name}
                </span>
                <ChevronsUpDown className="hidden size-3 text-muted sm:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <div className="px-2.5 py-2">
                <p className="truncate text-[14px] font-medium text-ink">{session.user.display_name}</p>
                <p className="truncate text-[12.5px] text-muted">{session.user.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/app/settings">
                  <Settings className="size-3.5" /> Workspace settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/app/settings/members">
                  <Users className="size-3.5" /> Members
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/app/settings/billing">
                  <CreditCard className="size-3.5" /> Plan &amp; billing
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={signOut} disabled={signingOut} className="text-danger">
                <LogOut className="size-3.5" /> {signingOut ? "Signing out…" : "Sign out"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
