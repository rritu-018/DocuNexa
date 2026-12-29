export const MAX_INSTRUCTIONS = 2000;

/** Starting points people can click and then edit. */
export const requestExamples = [
  {
    label: "EMI statement",
    text: "Borrower, loan account, loan amount, interest rate, monthly EMI, outstanding balance, and a table of every EMI with due date, principal, interest and balance, as an Excel file",
  },
  {
    label: "Invoice",
    text: "Supplier, invoice number, invoice date, due date, tax, total, and a table of all line items with description, quantity and amount, as a Word document",
  },
  {
    label: "Bank statement",
    text: "Account holder, account number, opening balance, closing balance and a table of all transactions with date, description and amount, as CSV",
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
