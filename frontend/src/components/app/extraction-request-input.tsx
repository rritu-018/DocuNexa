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
        rows={3}
        placeholder="For example: borrower, loan account, monthly EMI, and a table of every payment"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {requestExamples.map((example) => (
            <button
              key={example.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(example.text)}
              className="focus-ring rounded-md bg-ink/[0.06] px-2.5 py-1 text-[13.5px] text-ink-soft transition-colors hover:bg-ink/[0.11] hover:text-ink disabled:opacity-50"
            >
              {example.label}
            </button>
          ))}
        </div>
        {value.length > MAX_INSTRUCTIONS * 0.8 ? (
          <span className="numeric text-[13px] text-muted">
            {value.length}/{MAX_INSTRUCTIONS}
          </span>
        ) : null}
      </div>
    </div>
  );
}
