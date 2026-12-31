"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";

const LIBRARY = "/app/documents";

/** One search for the whole app. It always answers on the Documents page. */
export function SearchBox() {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === LIBRARY ? (params.get("search") ?? "") : "";
  // Keyed, so going back or clearing filters also changes what the box says.
  return <SearchField key={current} current={current} />;
}

function SearchField({ current }: { current: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(current);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      if (event.key !== "/" || typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function search(term: string) {
    // Other filters stay on when the library is already open.
    const next = new URLSearchParams(pathname === LIBRARY ? params.toString() : "");
    next.delete("page");
    if (term) next.set("search", term);
    else next.delete("search");
    const query = next.toString();
    router.push(query ? `${LIBRARY}?${query}` : LIBRARY);
  }

  return (
    <form
      role="search"
      className="relative w-full max-w-[380px]"
      onSubmit={(event) => {
        event.preventDefault();
        search(value.trim());
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Find a document"
        aria-label="Find a document"
        aria-keyshortcuts="/"
        enterKeyHint="search"
        className="focus-ring h-9 w-full rounded-lg bg-field pl-9.5 pr-9 text-[14px] text-ink placeholder:text-muted"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            setValue("");
            if (current) search("");
            input.current?.focus();
          }}
          className="focus-ring absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink"
          aria-label="Clear search"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
}
