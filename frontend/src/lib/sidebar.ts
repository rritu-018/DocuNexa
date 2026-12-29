import { useSyncExternalStore } from "react";
import { SIDEBAR_KEY } from "@/lib/session-hint";

const CHANGED = "docunexa:sidebar-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

function isCollapsed() {
  return document.documentElement.dataset.sidebar === "collapsed";
}

/** The width itself comes from CSS, so a collapsed sidebar is right on first paint. */
export function useSidebarCollapsed() {
  return useSyncExternalStore(subscribe, isCollapsed, () => false);
}

export function toggleSidebar() {
  const collapse = !isCollapsed();
  if (collapse) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try {
    if (collapse) localStorage.setItem(SIDEBAR_KEY, "collapsed");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
  window.dispatchEvent(new Event(CHANGED));
}
