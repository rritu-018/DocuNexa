import * as React from "react";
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
    <div
      className={cn(
        "flex gap-3 sm:flex-row sm:items-start sm:justify-between",
        description ? "flex-col" : "items-start justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="font-display text-[1.625rem] font-semibold! leading-10 text-ink">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-[14px] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            description && "w-full [&>*]:grow sm:w-auto sm:[&>*]:grow-0",
          )}
        >
          {actions}
        </div>
      ) : null}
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
