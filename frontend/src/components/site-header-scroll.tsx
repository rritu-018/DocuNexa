"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Wraps the sticky marketing header and slides it out of view while the
 * user scrolls down, bringing it back on scroll-up or near the top.
 */
export function SiteHeaderScroll({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = React.useState(true);
  const [atTop, setAtTop] = React.useState(true);
  const lastScrollY = React.useRef(0);
  const ticking = React.useRef(false);

  React.useEffect(() => {
    function onScroll() {
      if (ticking.current) return;
      ticking.current = true;
      window.requestAnimationFrame(() => {
        const scrollY = window.scrollY;
        const next = scrollY <= 64 || scrollY < lastScrollY.current;
        lastScrollY.current = scrollY;
        setVisible(next);
        setAtTop(scrollY <= 24);
        ticking.current = false;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      data-topbar="site"
      data-at-top={atTop}
      onFocus={() => setVisible(true)}
      onPointerEnter={() => setVisible(true)}
      aria-hidden={!visible}
      className={cn(
        "group/bar sticky top-0 z-40 transition-transform duration-300 ease-out motion-reduce:transition-none",
        !visible && "-translate-y-full",
      )}
    >
      {children}
    </div>
  );
}
