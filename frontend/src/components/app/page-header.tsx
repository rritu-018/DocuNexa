import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="font-display text-[clamp(1.8rem,3vw,2.35rem)] font-semibold leading-[1.08] tracking-[-0.035em] text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 [&>*]:grow sm:w-auto sm:[&>*]:grow-0">{actions}</div> : null}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="w-full flex items-start justify-between gap-4">
      <div>
        <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {description ? <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  href,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  href?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  // Only the icon carries the state colour; the number stays in plain ink.
  const tones = {
    default: "bg-accent/12 text-accent",
    good: "bg-success-soft text-success",
    warn: "bg-warning-soft text-warning",
    bad: "bg-danger-soft text-danger",
  };
  const body = (
    <>
      <span className="flex items-center gap-2.5">
        {icon ? (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4",
              tones[tone],
            )}
          >
            {icon}
          </span>
        ) : null}
        <span className="text-[14px] font-medium text-ink-soft">{label}</span>
      </span>
      <span className="mt-4 block font-display text-[2.25rem] leading-none text-ink numeric">{value}</span>
      {hint ? <span className="mt-2.5 block text-[13px] leading-snug text-muted">{hint}</span> : null}
    </>
  );
  const box = "block rounded-xl border border-line bg-surface p-4 shadow-card sm:p-5";
  if (!href) return <div className={box}>{body}</div>;
  return (
    <Link
      href={href}
      className={cn(box, "focus-ring transition-colors duration-150 hover:border-raised-line hover:bg-surface-muted")}
    >
      {body}
    </Link>
  );
}
