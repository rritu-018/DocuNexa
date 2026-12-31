"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { filterKeys } from "./filter-keys";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const processingOptions = [
  { value: "all", label: "Any status" },
  { value: "review_required", label: "Review required" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "uploaded,queued,extracting,validating", label: "In progress" },
];

const reviewOptions = [
  { value: "all", label: "Any decision" },
  { value: "not_reviewed", label: "Not reviewed" },
  { value: "in_review", label: "In review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const validationOptions = [
  { value: "all", label: "Any checks" },
  { value: "invalid", label: "Needs correction" },
  { value: "warnings", label: "Warnings" },
  { value: "valid", label: "No issues" },
];

const typeOptions = [
  { value: "all", label: "Any type" },
  { value: "supplier_invoice", label: "Supplier invoice" },
  { value: "sales_invoice", label: "Sales invoice" },
  { value: "receipt", label: "Receipt" },
  { value: "credit_note", label: "Credit note" },
  { value: "purchase_order", label: "Purchase order" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const sortOptions = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "document_date:desc", label: "Latest document date" },
  { value: "total_amount:desc", label: "Largest total" },
  { value: "vendor_name:asc", label: "Vendor A–Z" },
  { value: "updated_at:desc", label: "Recently updated" },
];

/** One-click views. Each is one search parameter, and picking one drops the others. */
const views = [
  { label: "All", key: null, value: null },
  { label: "Needs review", key: "needs_review", value: "true" },
  { label: "Approved", key: "approved_only", value: "true" },
  { label: "Possible duplicates", key: "has_duplicates", value: "true" },
  { label: "Failed", key: "processing", value: "failed" },
] as const;

export function DocumentFilters() {
  const searchParams = useSearchParams();

  // The panel is keyed by the committed search term so navigating (back/forward or
  // "clear filters") re-seeds the input without a state-syncing effect.
  return <DocumentFiltersPanel key={searchParams.get("search") ?? ""} />;
}

function DocumentFiltersPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  const currentSort = `${searchParams.get("sort") ?? "created_at"}:${searchParams.get("direction") ?? "desc"}`;

  function update(patch: Record<string, string | null>, keepPage = false) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (!value || value === "all" || value === "") params.delete(key);
      else params.set(key, value);
    }
    if (!keepPage) params.delete("page");
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname));
  }

  const hasFilters = filterKeys.some((key) => searchParams.has(key));

  const activeView = views.find((view) => view.key && searchParams.get(view.key) === view.value) ?? views[0];

  function openView(view: (typeof views)[number]) {
    const patch: Record<string, string | null> = {};
    for (const other of views) {
      if (other.key && searchParams.get(other.key) === other.value) patch[other.key] = null;
    }
    if (view.key) patch[view.key] = view.value;
    update(patch);
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <div
        className="scrollbar-thin -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
        role="group"
        aria-label="Views"
      >
        {views.map((view) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={view === activeView}
            onClick={() => openView(view)}
            className="focus-ring -mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-[13.5px] font-medium text-muted -outline-offset-2! transition-colors hover:text-ink aria-pressed:border-accent aria-pressed:text-ink"
          >
            {view.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form
          className="relative min-w-0 grow basis-full lg:basis-60"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            update({ search: search.trim() || null });
          }}
        >
          <span className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 text-muted">
            {pending ? <Spinner className="size-3.5" /> : <Search className="size-3.5" />}
          </span>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search vendor, number or filename"
            className="h-9 border-line px-9 text-[13.5px] sm:h-9"
            aria-label="Search documents"
            enterKeyHint="search"
          />
          {search ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                update({ search: null });
              }}
              className="focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </form>

        {/* One line on phones, scrolled sideways. */}
        <div className="scrollbar-thin -mx-4 flex min-w-0 basis-[calc(100%+2rem)] items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:basis-auto sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          <FilterSelect
            value={searchParams.get("processing") ?? "all"}
            onChange={(value) => update({ processing: value })}
            options={processingOptions}
            label="Processing status"
          />
          <FilterSelect
            value={searchParams.get("review") ?? "all"}
            onChange={(value) => update({ review: value })}
            options={reviewOptions}
            label="Review decision"
          />
          <FilterSelect
            value={searchParams.get("validation") ?? "all"}
            onChange={(value) => update({ validation: value })}
            options={validationOptions}
            label="Checks"
          />
          <FilterSelect
            value={searchParams.get("document_type") ?? "all"}
            onChange={(value) => update({ document_type: value })}
            options={typeOptions}
            label="Document type"
          />
          <FilterSelect
            value={currentSort}
            onChange={(value) => {
              const [sort = "", direction = "desc"] = value.split(":");
              if (sort) update({ sort, direction: direction || "desc" });
            }}
            options={sortOptions}
            label="Sort order"
          />
          {hasFilters ? (
            <button
              type="button"
              onClick={() => startTransition(() => router.push(pathname))}
              className="focus-ring h-9 shrink-0 rounded-lg px-2 text-[13px] font-medium text-accent hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FilterSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-auto shrink-0 border-line text-[13.5px] sm:h-9 sm:text-[13.5px]" aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
