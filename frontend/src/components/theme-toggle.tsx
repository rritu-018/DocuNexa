"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Moon, Sun } from "lucide-react";

const CHANGED = "docunexa:theme";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function prefersLight() {
  try {
    return localStorage.getItem("theme") === "light";
  } catch {
    return false;
  }
}

/**
 * Dark is the default. People working in the app can switch to light; the
 * public pages are always dark, so the switch is not shown there.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const inApp = /^\/app(\/|$)/.test(usePathname());
  const light = useSyncExternalStore(subscribe, prefersLight, () => false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", !(inApp && light));
  }, [inApp, light]);

  if (!inApp) return null;

  function toggle() {
    try {
      localStorage.setItem("theme", light ? "dark" : "light");
    } catch {
      return;
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  const label = light ? "Switch to dark theme" : "Switch to light theme";
  return (
    <button type="button" onClick={toggle} className={className} aria-label={label} title={label}>
      {light ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
    </button>
  );
}
