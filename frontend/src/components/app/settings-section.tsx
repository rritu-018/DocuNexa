/** One subject per section: its name on the left, its controls on the right. */
export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-x-12 gap-y-5 border-b border-line py-9 first:pt-2 last:border-0 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="font-display text-[1.25rem] text-ink">{title}</h2>
        {description ? <p className="mt-1 text-[14px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      <div className="max-w-[560px] space-y-6">{children}</div>
    </section>
  );
}
