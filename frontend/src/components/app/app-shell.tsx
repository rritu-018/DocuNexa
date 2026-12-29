"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Building2,
  Check,
  ChevronsUpDown,
  CircleHelp,
  CopyCheck,
  CreditCard,
  FileStack,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { MeResponse } from "@/lib/api/types";
import { markSignedIn } from "@/lib/session-hint";
import { cn, initials } from "@/lib/utils";
import { Logo, LogoMark } from "@/components/brand";
import { PinnedThemeToggle } from "@/components/theme-toggle";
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
import { Input, Label } from "@/components/ui/input";
import { SessionProvider, useSession } from "./session-provider";

interface QueueCounts {
  pending_review: number;
  pending_duplicates: number;
}

const primaryNav = [
  { label: "Overview", href: "/app", icon: LayoutDashboard, exact: true },
  { label: "Documents", href: "/app/documents", icon: FileStack },
  { label: "Review", href: "/app/review", icon: ShieldCheck, countKey: "pending_review" as const },
  { label: "Duplicates", href: "/app/duplicates", icon: CopyCheck, countKey: "pending_duplicates" as const },
  { label: "Exports", href: "/app/exports", icon: ArrowUpRight },
  { label: "Activity", href: "/app/activity", icon: History },
];

const manageNav = [
  { label: "Settings", href: "/app/settings", icon: Settings, exact: true },
  { label: "Members", href: "/app/settings/members", icon: Users },
  { label: "Plan & billing", href: "/app/settings/billing", icon: CreditCard },
];

export function AppShell({
  session,
  counts,
  children,
}: {
  session: MeResponse;
  counts: QueueCounts;
  children: React.ReactNode;
}) {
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

  // Scrolling up (or reaching the top) always brings the bar back, which
  // also covers arriving on a new page, since Next scrolls to the top there.
  void pathname;

  return (
    <SessionProvider session={session}>
      <div className="min-h-screen bg-paper">
        <PinnedThemeToggle />
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-light/10 bg-rail text-light/75 lg:flex">
          <SidebarContent counts={counts} />
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-veil backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            />
            <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-rail text-light/75 shadow-lift">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-3 rounded p-2 text-muted hover:bg-light/10 hover:text-light"
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
              <SidebarContent counts={counts} onNavigate={() => setMobileOpen(false)} />
            </aside>
          </div>
        ) : null}

        <div className="lg:pl-[244px]">
          <Topbar
            onOpenMenu={() => setMobileOpen(true)}
            onInteract={() => setTopbarVisible(true)}
            visible={topbarVisible}
          />
          <main className="mx-auto w-full max-w-[1480px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-8">
            <DemoBanner />
            <div key={pathname}>{children}</div>
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}

function SidebarContent({
  counts,
  onNavigate,
}: {
  counts: QueueCounts;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <>
      <div className="flex h-16 items-center border-b border-light/10 px-5">
        <Logo href="/app" tone="light" />
      </div>
      <div className="px-3 pt-4">
        <WorkspaceSwitcher />
      </div>

      <nav className="scrollbar-thin mt-5 flex-1 overflow-y-auto px-3 pb-4" aria-label="Workspace">
        <p className="px-2 pb-2 text-[12px] font-semibold text-light/55">
          Workspace
        </p>
        <ul className="space-y-0.5">
          {primaryNav.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            const count = item.countKey ? counts[item.countKey] : 0;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group side-link flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px]",
                    active
                      ? "font-semibold text-light"
                      : "font-medium text-light/70 hover:bg-light/[0.08] hover:text-light",
                  )}
                >
                  <item.icon className={cn("size-4", active ? "text-logo-line" : "text-light/55")} />
                  <span className="flex-1">{item.label}</span>
                  {count > 0 ? (
                    <span className="min-w-5 rounded-full bg-light/20 px-1.5 py-0.5 text-center text-[12px] font-semibold text-light numeric">
                      {count}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="mt-6 px-2 pb-2 text-[12px] font-semibold text-light/55">
          Manage
        </p>
        <ul className="space-y-0.5">
          {manageNav.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "side-link flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px]",
                    active
                      ? "font-semibold text-light"
                      : "font-medium text-light/70 hover:bg-light/[0.08] hover:text-light",
                  )}
                >
                  <item.icon className={cn("size-4", active ? "text-logo-line" : "text-light/55")} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-light/10 p-3">
        <div className="rounded-lg bg-light/[0.035] p-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-3.5 text-light/75" />
            <p className="text-[12.5px] font-medium text-light">You have the last word</p>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-light/65">
            If the numbers don&apos;t add up, a document can&apos;t be approved without a written reason.
          </p>
          <Link
            href="/privacy#security"
            onClick={onNavigate}
            className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] text-light/85 underline underline-offset-2 hover:text-light"
          >
            How your files are protected <ArrowUpRight className="size-2.5" />
          </Link>
        </div>
      </div>
    </>
  );
}

function WorkspaceSwitcher() {
  const session = useSession();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];

  async function switchWorkspace(workspaceId: string) {
    if (workspaceId === active?.workspace_id) return;
    setSwitching(true);
    try {
      await api.post("/api/v1/auth/active-workspace", { workspace_id: workspaceId });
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
            className="focus-ring flex w-full items-center gap-2.5 rounded-lg border border-light/10 bg-light/[0.045] px-2.5 py-2 text-left transition-colors hover:bg-light/[0.075]"
            disabled={switching}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-light/15 text-[12px] font-semibold text-light">
              {initials(active?.workspace_name ?? "Workspace")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-light">
                {active?.workspace_name ?? "No workspace"}
              </span>
              <span className="block text-[12px] capitalize text-light/70">
                {active?.role ?? "member"}{active?.is_demo ? ", demo" : ""}
              </span>
            </span>
            <ChevronsUpDown className="size-3 shrink-0 text-muted" />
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
      aria-hidden={!visible}
      className={cn(
        "sticky top-0 z-30 border-b border-line bg-paper transition-transform duration-300 ease-out motion-reduce:transition-none",
        !visible && "-translate-y-full",
      )}
    >
      <div className="flex h-14 items-center justify-between gap-2 pl-4 pr-14 sm:h-16 sm:pl-6 sm:pr-16 lg:pl-8 lg:pr-16">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMenu}
            className="focus-ring rounded-md p-2 text-ink-soft hover:bg-paper-deep lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="size-4.5" />
          </button>
          <div className="hidden items-center gap-2 text-[13px] text-muted sm:flex">
            <span className="font-medium text-ink-soft">{active?.workspace_name ?? "Workspace"}</span>
            {active?.is_demo ? <Badge variant="accent" className="ml-1 py-0 text-[12px]">Demo data</Badge> : null}
          </div>
          <span className="sm:hidden">
            <LogoMark className="size-7" />
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/privacy#security"
            className="focus-ring hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors hover:bg-paper-deep hover:text-ink sm:flex"
          >
            <CircleHelp className="size-3.5" /> Help
          </Link>
          <span className="hidden h-5 w-px bg-line sm:block" />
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

function DemoBanner() {
  const session = useSession();
  const active =
    session.memberships.find((m) => m.workspace_id === session.active_workspace_id) ??
    session.memberships[0];
  if (!active?.is_demo) return null;

  return (
    <div className="mb-5 flex flex-col gap-2 rounded-lg bg-accent/10 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <Activity className="mt-0.5 size-3.5 shrink-0 text-accent" />
        <p className="text-[13px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-ink">Demo workspace.</span> Every document, vendor and amount
          here is fictional and generated for this visit.
        </p>
      </div>
      <Link
        href="/signup"
        className="shrink-0 text-[13px] font-semibold text-accent underline-offset-4 hover:underline"
      >
        Create your own workspace
      </Link>
    </div>
  );
}
