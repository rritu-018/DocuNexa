"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrendPoint } from "@/lib/api/types";

function formatDay(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function TrendChart({ data }: { data: TrendPoint[] }) {
  // Whole-number ticks that stop just above the busiest day.
  const peak = Math.max(2, ...data.map((point) => Math.max(point.uploaded, point.approved)));
  const step = Math.ceil(peak / 4);
  const steps = Math.ceil(peak / step);
  const ticks = Array.from({ length: steps + 1 }, (_, index) => index * step);
  return (
    <div className="relative h-[200px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 0, left: -22, bottom: 0 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="date"
            tickFormatter={formatDay}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            minTickGap={28}
          />
          <YAxis
            allowDecimals={false}
            ticks={ticks}
            domain={[0, steps * step]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            width={38}
          />
          <Tooltip
            cursor={{ fill: "var(--paper-deep)", opacity: 0.6 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-lift">
                  <p className="text-[12px] font-medium text-muted">
                    {formatDay(String(label))}
                  </p>
                  {payload.map((entry) => (
                    <p key={entry.dataKey as string} className="mt-1 flex items-center gap-2 text-[13px] text-ink">
                      <span
                        className="size-2 rounded-[2px]"
                        style={{ background: entry.dataKey === "approved" ? "var(--chart-2)" : "var(--chart-1)" }}
                      />
                      <span className="capitalize text-muted">{entry.dataKey as string}</span>
                      <span className="ml-auto font-medium numeric">{entry.value as number}</span>
                    </p>
                  ))}
                </div>
              );
            }}
          />
          <Bar dataKey="uploaded" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={12} />
          <Bar dataKey="approved" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={12} />
        </BarChart>
      </ResponsiveContainer>
      <table className="sr-only">
        <caption>Documents uploaded and approved by day</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Uploaded</th>
            <th>Approved</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.date}>
              <td>{formatDay(point.date)}</td>
              <td>{point.uploaded}</td>
              <td>{point.approved}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
