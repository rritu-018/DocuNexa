"use client";

import * as React from "react";

/**
 * Keeps the marketing header in view, since it holds the only sign-up button,
 * and marks when the page is at the top so the bar can sit clear over a photo.
 */
export function SiteHeaderScroll({ children }: { children: React.ReactNode }) {
  const [atTop, setAtTop] = React.useState(true);

  React.useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY <= 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div data-topbar="site" data-at-top={atTop} className="group/bar sticky top-0 z-40">
      {children}
    </div>
  );
}
