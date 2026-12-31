import { PageHeader } from "./page-header";
import { SectionTabs } from "./section-tabs";

export function ReviewHeader({
  toReview,
  duplicates,
  actions,
}: {
  toReview?: number;
  duplicates?: number;
  actions?: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <PageHeader title="Review" actions={actions} />
      <SectionTabs
        label="Review"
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
