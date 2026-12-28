import Link from "next/link";
import { cn } from "@/lib/utils";

/** A page with one line marked, and the mark carried out to an answer. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#2340d9" />
      <path d="M6.5 5.500h10L21 10v16.500H6.500z" fill="#fff" />
      <path d="M16.5 5.500V10H21z" fill="#a9b8ff" />
      <path
        d="M9.5 13.200h5M9.5 22.300h6.5"
        stroke="#2340d9"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity=".45"
      />
      <path d="M9.5 17.800h15" stroke="#ffe94a" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="25" cy="17.8" r="2.9" fill="#ffe94a" />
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
  tone?: "ink" | "light";
}) {
  return (
    <Link
      href={href}
      className={cn("focus-ring inline-flex items-center gap-2.5 rounded-md", className)}
    >
      <LogoMark className={tone === "light" ? "rounded-[8px] ring-1 ring-white/25" : undefined} />
      <span
        className={cn(
          "font-display text-[20px] leading-none",
          tone === "light" ? "text-white" : "text-ink",
        )}
      >
        DocuNexa
      </span>
    </Link>
  );
}
