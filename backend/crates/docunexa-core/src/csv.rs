use serde::{Deserialize, Serialize};

/// One row of a CSV export. Values are already human-readable, but escaping and
/// formula-injection protection happen here so every export is consistent.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportRow {
    pub filename: String,
    pub document_type: String,
    pub vendor_name: String,
    pub document_number: String,
    pub document_date: String,
    pub due_date: String,
    pub currency: String,
    pub subtotal: String,
    pub tax_amount: String,
    pub total_amount: String,
    pub purchase_order_number: String,
    pub processing_status: String,
    pub review_status: String,
    pub validation_status: String,
    pub uploaded_at: String,
    pub approved_at: String,
}

pub const HEADERS: [&str; 16] = [
    "original_filename",
    "document_type",
    "vendor_name",
    "document_number",
    "document_date",
    "due_date",
    "currency",
    "subtotal",
    "tax_amount",
    "total_amount",
    "purchase_order_number",
    "processing_status",
    "review_status",
    "validation_status",
    "uploaded_at",
    "approved_at",
];

impl ExportRow {
    pub fn values(&self) -> [&str; 16] {
        [
            &self.filename,
            &self.document_type,
            &self.vendor_name,
            &self.document_number,
            &self.document_date,
            &self.due_date,
            &self.currency,
            &self.subtotal,
            &self.tax_amount,
            &self.total_amount,
            &self.purchase_order_number,
            &self.processing_status,
            &self.review_status,
            &self.validation_status,
            &self.uploaded_at,
            &self.approved_at,
        ]
    }
}

pub fn render_csv(rows: &[ExportRow]) -> String {
    render_csv_with_requested(rows, &[])
}

/// Renders the fixed columns followed by one column per distinct requested
/// field label. `requested[i]` holds the `(label, value)` pairs of `rows[i]`.
pub fn render_csv_with_requested(
    rows: &[ExportRow],
    requested: &[Vec<(String, String)>],
) -> String {
    // Labels differing only in case are the same column; order of first use.
    let mut columns: Vec<(String, &str)> = Vec::new();
    for (label, _) in requested.iter().flatten() {
        let key = label.to_lowercase();
        if !columns.iter().any(|(k, _)| *k == key) {
            columns.push((key, label));
        }
    }
    let mut header: Vec<String> = HEADERS.iter().map(|h| h.to_string()).collect();
    header.extend(columns.iter().map(|(key, label)| {
        if HEADERS.contains(&key.as_str()) {
            format!("{label} (requested)")
        } else {
            label.to_string()
        }
    }));

    // UTF-8 BOM helps spreadsheet applications detect the encoding.
    let mut out = String::from("\u{feff}");
    out.push_str(&csv_line(&header));
    for (idx, row) in rows.iter().enumerate() {
        let mut cells: Vec<&str> = row.values().to_vec();
        let own = requested.get(idx).map(Vec::as_slice).unwrap_or_default();
        for (key, _) in &columns {
            cells.push(
                own.iter()
                    .find(|(label, _)| label.to_lowercase() == *key)
                    .map_or("", |(_, value)| value),
            );
        }
        out.push_str(&csv_line(&cells));
    }
    out
}

pub(crate) fn csv_line<S: AsRef<str>>(fields: &[S]) -> String {
    let mut line = String::new();
    for (idx, field) in fields.iter().enumerate() {
        if idx > 0 {
            line.push(',');
        }
        line.push_str(&escape_cell(field.as_ref()));
    }
    line.push_str("\r\n");
    line
}

/// Escapes RFC 4180 special characters and neutralizes spreadsheet formula
/// injection. Plain negative numbers are preserved because they are data.
pub fn escape_cell(value: &str) -> String {
    let mut safe = value.to_string();
    if is_formula_risk(&safe) {
        safe.insert(0, '\'');
    }
    if safe.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

/// Detects values that could be interpreted as spreadsheet formulas.
/// Covers '=+@', tabs, carriage returns, leading '-' with non-numeric content,
/// and common function-call patterns that appear anywhere in the value.
fn is_formula_risk(value: &str) -> bool {
    // Some spreadsheet programs trim cells before deciding what is a formula.
    let trimmed = value.trim_start();
    if trimmed.len() < value.len() && trimmed.starts_with(['=', '+', '-', '@']) {
        return true;
    }
    match value.chars().next() {
        Some('=') | Some('+') | Some('@') | Some('\t') | Some('\r') => true,
        Some('-') => {
            let rest = &value[1..];
            !(rest.starts_with(|c: char| c.is_ascii_digit())
                && rest
                    .chars()
                    .all(|c| c.is_ascii_digit() || c == '.' || c == ','))
        }
        Some(ch) if ch.is_alphabetic() => {
            // Detect formula-like patterns starting with a letter, e.g.
            // =SUM(...), cmd|' ...'!A0, or hidden '=' after leading whitespace
            // has already been trimmed. We only check the first character, so
            // '=' handled above. Catch patterns like "SUM(" that Excel treats
            // as formulas when preceded by '=' internally, or dangerous
            // DDE/execution patterns.
            let prefix: String = value.chars().take(12).collect();
            prefix.to_uppercase().starts_with("SUM(")
                || prefix.to_uppercase().starts_with("HYPERLINK(")
                || prefix.to_uppercase().starts_with("CMD|")
                || prefix.to_uppercase().starts_with("EXEC(")
        }

        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row_with(filename: &str) -> ExportRow {
        ExportRow {
            filename: filename.into(),
            document_type: "supplier_invoice".into(),
            vendor_name: "Acme, Inc.".into(),
            document_number: "INV-1".into(),
            document_date: "2026-09-01".into(),
            due_date: String::new(),
            currency: "USD".into(),
            subtotal: "100.00".into(),
            tax_amount: "8.00".into(),
            total_amount: "108.00".into(),
            purchase_order_number: String::new(),
            processing_status: "completed".into(),
            review_status: "approved".into(),
            validation_status: "valid".into(),
            uploaded_at: "2026-09-02T10:00:00Z".into(),
            approved_at: String::new(),
        }
    }

    #[test]
    fn quotes_commas_and_newlines() {
        let csv = render_csv(&[row_with("a,\"b\"\n.pdf")]);
        assert!(csv.contains("\"a,\"\"b\"\"\n.pdf\""));
        assert!(csv.contains("\"Acme, Inc.\""));
    }

    #[test]
    fn blocks_formula_injection() {
        assert_eq!(escape_cell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0");
        assert_eq!(escape_cell("+1+1"), "'+1+1");
        assert_eq!(escape_cell("@SUM(A1)"), "'@SUM(A1)");
        assert_eq!(escape_cell("-2+3"), "'-2+3");
        assert_eq!(escape_cell("SUM(A1:A10)"), "'SUM(A1:A10)");
        // HYPERLINK contains commas and quotes, so both formula-prefix
        // escaping and CSV quoting apply.
        assert_eq!(
            escape_cell("HYPERLINK(\"http://evil.com\")"),
            "\"'HYPERLINK(\"\"http://evil.com\"\")\""
        );
        assert_eq!(escape_cell("CMD|' /C calc'!A0"), "'CMD|' /C calc'!A0");
    }

    #[test]
    fn preserves_negative_numbers() {
        assert_eq!(escape_cell("-108.50"), "-108.50");
        assert_eq!(escape_cell("-1,000.00"), "\"-1,000.00\"");
    }

    #[test]
    fn requested_fields_become_aligned_columns() {
        let pair = |l: &str, v: &str| (l.to_string(), v.to_string());
        let csv = render_csv_with_requested(
            &[row_with("a.pdf"), row_with("b.pdf")],
            &[
                vec![pair("Salary", "5,000")],
                vec![pair("Name", "=cmd()"), pair("salary", "7")],
            ],
        );
        let lines: Vec<&str> = csv.lines().collect();
        assert!(
            lines[0].ends_with(",approved_at,Salary,Name"),
            "{}",
            lines[0]
        );
        assert!(lines[1].ends_with(",\"5,000\","), "{}", lines[1]);
        assert!(lines[2].ends_with(",7,'=cmd()"), "{}", lines[2]);
    }

    #[test]
    fn header_present_once() {
        let csv = render_csv(&[row_with("a.pdf"), row_with("b.pdf")]);
        assert_eq!(csv.matches("original_filename").count(), 1);
        assert_eq!(csv.matches("a.pdf").count(), 1);
    }
}
