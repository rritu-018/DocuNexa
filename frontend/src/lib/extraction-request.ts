export const MAX_INSTRUCTIONS = 2000;

/** Starting points people can click and then edit. */
export const requestExamples = [
  {
    label: "Contract",
    text: "Parties, start date, end date, notice period, governing law and a list of all payment obligations",
  },
  {
    label: "CV",
    text: "Candidate name, email, phone, total years of experience, skills, and a table of past jobs with company, role and dates",
  },
  {
    label: "Bank statement",
    text: "Account holder, account number, opening balance, closing balance and a table of all transactions with date, description and amount",
  },
];

export type RequestedValue =
  | { kind: "text"; text: string }
  | { kind: "table"; columns: string[]; rows: Record<string, string>[] };

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Tables are stored as a JSON array of objects; everything else is text. */
export function parseRequestedValue(value: string): RequestedValue {
  const trimmed = value.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const isRecord = (item: unknown): item is Record<string, unknown> =>
        typeof item === "object" && item !== null && !Array.isArray(item);
      if (items.length > 0 && items.every(isRecord)) {
        const columns = [...new Set(items.flatMap((item) => Object.keys(item)))];
        const rows = items.map((item) =>
          Object.fromEntries(columns.map((column) => [column, cell(item[column])])),
        );
        return { kind: "table", columns, rows };
      }
    } catch {
      // Not JSON after all: show it as written.
    }
  }
  return { kind: "text", text: value };
}
