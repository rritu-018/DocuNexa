"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TAB =
  "focus-ring relative whitespace-nowrap rounded-sm pb-3 pt-1 text-[15px] font-medium text-muted transition-colors hover:text-ink";
const TAB_ON =
  "text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-ink";

export function TabRow({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "no-scrollbar -mx-4 flex gap-6 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0",
        className,
      )}
    >
      {children}
    </nav>
  );
}

function Count({ value }: { value?: number }) {
  return value ? <span className="numeric ml-1.5 text-warning">{value}</span> : null;
}

/** Tabs that are pages of their own. */
export function SectionTabs({
  label,
  tabs,
  className,
}: {
  label: string;
  className?: string;
  tabs: { label: string; href: string; count?: number }[];
}) {
  const pathname = usePathname();
  return (
    <TabRow label={label} className={className}>
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`${TAB} ${active ? TAB_ON : ""}`}
          >
            {tab.label}
            <Count value={tab.count} />
          </Link>
        );
      })}
    </TabRow>
  );
}

/** Tabs that change what the current page shows. */
export function ViewTab({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`${TAB} ${active ? TAB_ON : ""}`}>
      {children}
      <Count value={count} />
    </button>
  );
}
