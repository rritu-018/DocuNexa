"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { filterKeys } from "./filter-keys";
import { TabRow, ViewTab } from "@/components/app/section-tabs";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const processingOptions = [
  { value: "all", label: "Any status" },
  { value: "review_required", label: "To review" },
  { value: "completed", label: "Ready" },
  { value: "failed", label: "Could not read" },
  { value: "uploaded,queued,extracting,validating", label: "Reading" },
];

const reviewOptions = [
  { value: "all", label: "Any decision" },
  { value: "not_reviewed", label: "Not decided" },
  { value: "in_review", label: "In review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const validationOptions = [
  { value: "all", label: "Any checks" },
  { value: "invalid", label: "With errors" },
  { value: "warnings", label: "Things to check" },
  { value: "valid", label: "Nothing found" },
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
  { label: "To review", key: "needs_review", value: "true" },
  { label: "Approved", key: "approved_only", value: "true" },
  { label: "Duplicates", key: "has_duplicates", value: "true" },
  { label: "Could not read", key: "processing", value: "failed" },
] as const;

/** Narrower than the views, so they stay folded away until they are used. */
const fineKeys = ["processing", "review", "validation", "document_type"];

export function DocumentFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [opened, setOpened] = useState(false);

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

  const fineCount = fineKeys.filter(
    (key) => searchParams.has(key) && !(key === activeView.key && searchParams.get(key) === activeView.value),
  ).length;
  const open = opened || fineCount > 0;

  return (
    <div className="space-y-4" aria-busy={pending}>
      <TabRow label="Views">
        {views.map((view) => (
          <ViewTab key={view.label} active={view === activeView} onClick={() => openView(view)}>
            {view.label}
          </ViewTab>
        ))}
      </TabRow>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3"
          aria-expanded={open}
          aria-controls="document-filters"
          onClick={() => setOpened(!open)}
          disabled={fineCount > 0}
        >
          <SlidersHorizontal /> Filter
        </Button>
        {open ? (
          <div id="document-filters" className="contents">
            <FilterSelect
              value={searchParams.get("document_type") ?? "all"}
              onChange={(value) => update({ document_type: value })}
              options={typeOptions}
              label="Document type"
            />
            <FilterSelect
              value={searchParams.get("processing") ?? "all"}
              onChange={(value) => update({ processing: value })}
              options={processingOptions}
              label="Status"
            />
            <FilterSelect
              value={searchParams.get("review") ?? "all"}
              onChange={(value) => update({ review: value })}
              options={reviewOptions}
              label="Decision"
            />
            <FilterSelect
              value={searchParams.get("validation") ?? "all"}
              onChange={(value) => update({ validation: value })}
              options={validationOptions}
              label="Checks"
            />
          </div>
        ) : null}
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpened(false);
              startTransition(() => router.push(pathname));
            }}
          >
            Clear
          </Button>
        ) : null}
        <div className="ml-auto">
          <FilterSelect
            value={currentSort}
            onChange={(value) => {
              const [sort = "", direction = "desc"] = value.split(":");
              if (sort) update({ sort, direction: direction || "desc" });
            }}
            options={sortOptions}
            label="Sort order"
          />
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
      <SelectTrigger className="h-9 w-auto border-transparent bg-field text-[14px] sm:h-9 sm:text-[14px]" aria-label={label}>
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
