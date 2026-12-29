import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * A table in the shape of a D, with one cell picked out: the data you asked for.
 * The table takes the text colour around it; public/icon.svg is the same drawing.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 23 24" className={cn("h-6 w-auto shrink-0", className)} aria-hidden>
      <path
        d="M2.5 0H8v6.667H0V2.5A2.5 2.5 0 0 1 2.5 0ZM0 8.667h8v6.667H0ZM0 17.333h8V24H2.5A2.5 2.5 0 0 1 0 21.5ZM10 0h1a12 12 0 0 1 10.75 6.667H10ZM10 17.333h11.75A12 12 0 0 1 11 24h-1Z"
        fill="currentColor"
      />
      <path d="M10 8.667h12.528a12 12 0 0 1 0 6.667H10Z" fill="var(--logo-cell)" />
    </svg>
  );
}

export function Logo({
  href = "/",
  className,
  tone = "ink",
}: {
  href?: string;
  className?: string;
  /** "inherit" takes the colour of the bar it sits in. */
  tone?: "ink" | "light" | "inherit";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "focus-ring inline-flex items-center gap-3 rounded-md",
        tone === "light" && "text-light [--logo-cell:var(--logo-line)]",
        tone === "ink" && "text-ink",
        className,
      )}
    >
      <LogoMark />
      <span className="font-display text-[22px] font-semibold! leading-none">DocuNexa</span>
    </Link>
  );
}
