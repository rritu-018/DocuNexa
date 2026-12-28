import Link from "next/link";
import { cn } from "@/lib/utils";

/** A page of text with one line lifted out of it: the data you asked for. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--day-ink)" />
      <path
        d="M8 10h9M8 22h9"
        stroke="var(--light)"
        strokeOpacity=".5"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M8 16h9" stroke="var(--logo-line)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="23" cy="16" r="3" fill="var(--signal)" />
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
      className={cn("focus-ring inline-flex items-center gap-2.5 rounded-md", className)}
    >
      <LogoMark />
      <span
        className={cn(
          "font-display text-[20px] leading-none",
          tone === "light" && "text-light",
          tone === "ink" && "text-ink",
        )}
      >
        DocuNexa
      </span>
    </Link>
  );
}
