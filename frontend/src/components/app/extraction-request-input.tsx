"use client";

import { Textarea } from "@/components/ui/input";
import { MAX_INSTRUCTIONS, requestExamples } from "@/lib/extraction-request";

export function ExtractionRequestInput({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={MAX_INSTRUCTIONS}
        disabled={disabled}
        rows={4}
        placeholder="e.g. Employee name, joining date, monthly salary, and a list of all allowances"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted">
          Examples:
          {requestExamples.map((example) => (
            <button
              key={example.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(example.text)}
              className="focus-ring rounded-full border border-line bg-paper px-2 py-0.5 text-ink-soft hover:border-line-strong disabled:opacity-50"
            >
              {example.label}
            </button>
          ))}
        </div>
        <span className="numeric text-[10.5px] text-muted">
          {value.length}/{MAX_INSTRUCTIONS}
        </span>
      </div>
    </div>
  );
}
