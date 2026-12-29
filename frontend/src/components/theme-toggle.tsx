"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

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

/** Dark is the default. The choice covers the whole site and is kept in this browser. */
export function ThemeToggle({ className }: { className?: string }) {
  const light = useSyncExternalStore(subscribe, prefersLight, () => false);

  useEffect(() => {
    // Read again: while the page hydrates, `light` is still the server's guess.
    const light = prefersLight();
    document.documentElement.classList.toggle("dark", !light);
    // The browser's own bar on phones follows the page.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", light ? "#f3f0ec" : "#0e1015");
  }, [light]);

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
    <button
      type="button"
      onClick={toggle}
      className={cn("focus-ring inline-flex shrink-0 items-center justify-center rounded-full", className)}
      aria-label={label}
      title={label}
    >
      {light ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
    </button>
  );
}

/** The same switch pinned to the top right, for pages without the site header. */
export function PinnedThemeToggle() {
  return (
    <ThemeToggle className="fixed right-[max(1rem,env(safe-area-inset-right))] top-[max(0.5rem,env(safe-area-inset-top))] z-50 size-10 border border-line bg-surface text-ink sm:top-3" />
  );
}
