import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The app's own icons, cut from the same table as the logo: solid cells with
 * one picked out. The picked cell is a lighter tint of the text colour until
 * something sets --glyph-cell.
 */
export type GlyphProps = { className?: string };
export type GlyphIcon = (props: GlyphProps) => ReactNode;

const CELL = "var(--glyph-cell, color-mix(in oklab, currentColor 45%, transparent))";

function Glyph({ className, children }: GlyphProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={cn("size-5 shrink-0", className)} aria-hidden>
      {children}
    </svg>
  );
}

export function OverviewGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <rect x="2" y="2" width="7" height="9.5" rx="1.75" />
      <rect x="11" y="2" width="7" height="4.5" rx="1.75" fill={CELL} />
      <rect x="2" y="13.5" width="7" height="4.5" rx="1.75" />
      <rect x="11" y="8.5" width="7" height="9.5" rx="1.75" />
    </Glyph>
  );
}

export function DocumentsGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M5 2h4.5v5.25c0 .7.55 1.25 1.25 1.25H16.5V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
      <path d="M11.5 2.4c0-.45.5-.65.8-.35l4.1 4c.3.3.1.8-.35.8h-3.8a.75.75 0 0 1-.75-.75Z" fill={CELL} />
    </Glyph>
  );
}

export function ReviewGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <rect x="2" y="3" width="14" height="3.25" rx="1.4" />
      <rect x="2" y="8.4" width="7" height="3.25" rx="1.4" />
      <rect x="2" y="13.75" width="5" height="3.25" rx="1.4" />
      <path
        d="m10.5 13 2.75 2.9L18 9.75"
        fill="none"
        stroke={CELL}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Glyph>
  );
}

export function DuplicatesGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M4 2h7a2 2 0 0 1 2 2v1H7.5A2.5 2.5 0 0 0 5 7.5V13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
      <rect x="7" y="7" width="11" height="11" rx="2" fill={CELL} />
    </Glyph>
  );
}

export function ExportsGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M2 13.1c0-.6.5-1.1 1.1-1.1h.8c.6 0 1.1.5 1.1 1.1V15h10v-1.9c0-.6.5-1.1 1.1-1.1h.8c.6 0 1.1.5 1.1 1.1V16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" />
      <path
        d="M8.5 3a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v4h2.3c.65 0 1 .75.55 1.25l-3.8 4.2a.75.75 0 0 1-1.1 0l-3.8-4.2C5.2 7.75 5.55 7 6.2 7h2.3Z"
        fill={CELL}
      />
    </Glyph>
  );
}

export function ActivityGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <circle cx="10" cy="10" r="6.9" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path
        d="M10 6.6V10l2.4 1.5"
        fill="none"
        stroke={CELL}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Glyph>
  );
}

export function SettingsGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <rect x="2" y="4.6" width="7.5" height="2.8" rx="1.4" />
      <circle cx="14.5" cy="6" r="3.5" fill={CELL} />
      <rect x="10.5" y="12.6" width="7.5" height="2.8" rx="1.4" />
      <circle cx="5.5" cy="14" r="3.5" />
    </Glyph>
  );
}

export function MembersGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <circle cx="7.5" cy="6.25" r="3.25" />
      <path d="M1.5 16.2C1.5 13 4.2 11 7.5 11s6 2 6 5.2c0 .45-.35.8-.8.8H2.3a.8.8 0 0 1-.8-.8Z" />
      <circle cx="14.75" cy="7.25" r="2.25" fill={CELL} />
      <path d="M15.2 17h2.5c.45 0 .8-.35.8-.8 0-2.7-1.7-4.7-4.3-4.9.8 1.2 1.3 2.7 1.3 4.4 0 .5-.1.9-.3 1.3Z" fill={CELL} />
    </Glyph>
  );
}

export function BillingGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M4 3h12a2 2 0 0 1 2 2v1.5H2V5a2 2 0 0 1 2-2Z" fill={CELL} />
      <path d="M2 8.5h16V15a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" />
    </Glyph>
  );
}

/** A page torn across. */
export function FailedGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M5 2h10a2 2 0 0 1 2 2v4l-3.5-1.5L10 9.5 6.5 6.5 3 8V4a2 2 0 0 1 2-2Z" fill={CELL} />
      <path d="m3 10.5 3.5-1.5 3.5 3 3.5-3 3.5 1.5V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </Glyph>
  );
}
