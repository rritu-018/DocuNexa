import { PageHeader } from "./page-header";
import { SectionTabs } from "./section-tabs";

/** One line, because the work below it needs the height. */
export function ReviewHeader({ toReview, duplicates }: { toReview?: number; duplicates?: number }) {
  return (
    <div className="flex items-end gap-8 border-b border-line">
      <h1 className="pb-2 font-display text-[1.625rem] leading-8 text-ink">Review</h1>
      <SectionTabs
        label="Review"
        className="mx-0 border-0 px-0"
        tabs={[
          { label: "Documents", href: "/app/review", count: toReview },
          { label: "Duplicates", href: "/app/duplicates", count: duplicates },
        ]}
      />
    </div>
  );
}

export function SettingsHeader() {
  return (
    <div className="space-y-5">
      <PageHeader title="Settings" />
      <SectionTabs
        label="Settings"
        tabs={[
          { label: "General", href: "/app/settings" },
          { label: "Members", href: "/app/settings/members" },
          { label: "Activity", href: "/app/activity" },
          { label: "Plan", href: "/app/settings/billing" },
        ]}
      />
    </div>
  );
}
