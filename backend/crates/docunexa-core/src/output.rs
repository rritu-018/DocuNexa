//! The output side of a request: which file the person asked for, and the
//! extracted values in a shape every file format can be written from.
//!
//! Text formats are rendered here. Excel, Word and PDF need real writers and
//! live in the server crate.

use std::collections::HashSet;
use std::fmt::Write as _;
use std::ops::Range;
use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Map, Value};

use crate::csv::csv_line;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputFormat {
    Xlsx,
    Csv,
    Json,
    Xml,
    Pdf,
    Docx,
    Html,
    Markdown,
    Text,
}

impl OutputFormat {
    pub const ALL: [Self; 9] = [
        Self::Xlsx,
        Self::Csv,
        Self::Json,
        Self::Xml,
        Self::Pdf,
        Self::Docx,
        Self::Html,
        Self::Markdown,
        Self::Text,
    ];

    /// The stored name, which is also the file extension.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Xlsx => "xlsx",
            Self::Csv => "csv",
            Self::Json => "json",
            Self::Xml => "xml",
            Self::Pdf => "pdf",
            Self::Docx => "docx",
            Self::Html => "html",
            Self::Markdown => "md",
            Self::Text => "txt",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|f| f.as_str() == value)
    }

    pub fn content_type(self) -> &'static str {
        match self {
            Self::Xlsx => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            Self::Csv => "text/csv; charset=utf-8",
            Self::Json => "application/json",
            Self::Xml => "application/xml",
            Self::Pdf => "application/pdf",
            Self::Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            Self::Html => "text/html; charset=utf-8",
            Self::Markdown => "text/markdown; charset=utf-8",
            Self::Text => "text/plain; charset=utf-8",
        }
    }
}

// ---------------------------------------------------------------------------
// Which file did the person ask for?
// ---------------------------------------------------------------------------

const NAMES: &str = r"(?P<name>ms\s+excel|microsoft\s+excel|excel|xlsx?|spreadsheet|csv|json|xml|pdf|ms\s+word|microsoft\s+word|word|docx|html|markdown|plain\s+text|txt|text\s+file)";
const KIND: &str = r"(?:\s+(?:file|format|document|doc|spreadsheet|workbook|sheet|output))?";

/// "as an Excel file", "export to CSV", "give me the data in JSON format".
static ASKED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"(?i)(?:[,;.]?\s*(?:and\s+|then\s+)?(?:please\s+)?\b(?:give|send|return|export|save|download|output|provide|make|create|put|show|deliver|generate|convert|want|need)\s+(?:(?:it|them|me|us|this|that|everything|all|the|a|an|result|results|data|output|file|value|values)\s+)*)?\b(?P<how>as|into|to|in|give\s+me|want|need|output|format|create|make|generate|return|export)\s*:?\s+(?P<article>an?\s+|one\s+)?{NAMES}{KIND}\b"
    ))
    .expect("asked format")
});

/// "Excel file with one row per payment", "CSV output". Weaker, because the
/// same words also describe the file that was uploaded.
static MENTIONED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"(?i)(?P<before>\w+)?\s*\b{NAMES}\s+(?:file|format|spreadsheet|workbook|output)\b"
    ))
    .expect("mentioned format")
});

fn named_format(name: &str) -> OutputFormat {
    let name = name.to_lowercase();
    match name.as_str() {
        "csv" => OutputFormat::Csv,
        "json" => OutputFormat::Json,
        "xml" => OutputFormat::Xml,
        "pdf" => OutputFormat::Pdf,
        "html" => OutputFormat::Html,
        "markdown" => OutputFormat::Markdown,
        "txt" => OutputFormat::Text,
        n if n.contains("text") => OutputFormat::Text,
        n if n.contains("word") || n == "docx" => OutputFormat::Docx,
        _ => OutputFormat::Xlsx,
    }
}

fn find_format(request: &str) -> Option<(OutputFormat, Range<usize>)> {
    for found in ASKED.captures_iter(request) {
        let format = named_format(&found["name"]);
        let whole = found.get(0).expect("whole match");
        let phrase = whole.as_str().to_lowercase();
        // "the total in pdf" describes the source, and "in word" is ordinary
        // English. Both need the word "file" or "format" to count.
        let vague = found["how"].eq_ignore_ascii_case("in")
            && found.name("article").is_none()
            && matches!(format, OutputFormat::Pdf | OutputFormat::Docx);
        if vague
            && !["file", "format", "document"]
                .iter()
                .any(|w| phrase.ends_with(w))
        {
            continue;
        }
        return Some((format, whole.range()));
    }
    const SOURCE_WORDS: [&str; 16] = [
        "the", "this", "that", "from", "attached", "uploaded", "source", "original", "given",
        "convert", "my", "our", "each", "every", "these", "input",
    ];
    MENTIONED.captures_iter(request).find_map(|found| {
        let before = found
            .name("before")
            .map(|b| b.as_str().to_lowercase())
            .unwrap_or_default();
        if SOURCE_WORDS.contains(&before.as_str()) {
            return None;
        }
        let start = found.name("name")?.start();
        Some((named_format(&found["name"]), start..found.get(0)?.end()))
    })
}

/// The file format a request asks for, or `None` when it names none.
pub fn requested_format(request: &str) -> Option<OutputFormat> {
    find_format(request).map(|(format, _)| format)
}

/// The request without the words that only choose a file format, so the label
/// matcher does not look for a field called "total as Excel".
pub fn without_format(request: &str) -> String {
    match find_format(request) {
        Some((_, range)) => format!("{}\n{}", &request[..range.start], &request[range.end..]),
        None => request.to_string(),
    }
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq)]
pub struct Table {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum OutputValue {
    Text(String),
    Table(Table),
}

#[derive(Debug, Clone)]
pub struct Entry {
    pub label: String,
    pub value: OutputValue,
}

/// Everything extracted from one document, in the order it was asked for.
#[derive(Debug, Clone)]
pub struct DocumentResult {
    pub filename: String,
    /// "Approved", "Not reviewed", ... so a file cannot pass for checked data.
    pub review_status: String,
    pub entries: Vec<Entry>,
}

impl DocumentResult {
    pub fn texts(&self) -> impl Iterator<Item = (&str, &str)> {
        self.entries.iter().filter_map(|e| match &e.value {
            OutputValue::Text(text) => Some((e.label.as_str(), text.as_str())),
            OutputValue::Table(_) => None,
        })
    }

    pub fn tables(&self) -> impl Iterator<Item = (&str, &Table)> {
        self.entries.iter().filter_map(|e| match &e.value {
            OutputValue::Table(table) => Some((e.label.as_str(), table)),
            OutputValue::Text(_) => None,
        })
    }
}

fn cell(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(s) => s.trim().to_string(),
        Value::Bool(b) => if *b { "Yes" } else { "No" }.into(),
        other => other.to_string(),
    }
}

/// Reads a stored value back. Tables are stored as a JSON array of objects.
pub fn output_value(stored: &str) -> OutputValue {
    let text = stored.trim();
    if text.starts_with('[') || text.starts_with('{') {
        let items = match serde_json::from_str::<Value>(text) {
            Ok(Value::Array(items)) => items,
            Ok(object @ Value::Object(_)) => vec![object],
            _ => Vec::new(),
        };
        if let Some(table) = table_from(&items) {
            return OutputValue::Table(table);
        }
    }
    OutputValue::Text(text.to_string())
}

fn table_from(items: &[Value]) -> Option<Table> {
    if items.is_empty() {
        return None;
    }
    if let Some(lists) = items
        .iter()
        .map(Value::as_array)
        .collect::<Option<Vec<_>>>()
    {
        let width = lists.iter().map(|l| l.len()).max()?;
        return (width > 0).then(|| Table {
            columns: (1..=width).map(|n| format!("Column {n}")).collect(),
            rows: lists
                .iter()
                .map(|l| {
                    (0..width)
                        .map(|i| l.get(i).map(cell).unwrap_or_default())
                        .collect()
                })
                .collect(),
        });
    }
    let records = items
        .iter()
        .map(Value::as_object)
        .collect::<Option<Vec<_>>>()?;
    let mut columns: Vec<String> = Vec::new();
    let mut known = HashSet::new();
    for key in records.iter().flat_map(|r| r.keys()) {
        if known.insert(key) {
            columns.push(key.clone());
        }
    }
    (!columns.is_empty()).then(|| Table {
        rows: records
            .iter()
            .map(|r| {
                columns
                    .iter()
                    .map(|c| r.get(c).map(cell).unwrap_or_default())
                    .collect()
            })
            .collect(),
        columns,
    })
}

/// A number a spreadsheet can calculate with, or `None` when turning the text
/// into a number would lose something: account numbers, leading zeros, dates.
pub fn as_number(text: &str) -> Option<f64> {
    static PLAIN: LazyLock<Regex> = LazyLock::new(|| {
        // 1234.50, 1,234.50 and the Indian 1,23,456.00
        Regex::new(r"^-?(?:0|[1-9]\d{0,10}|[1-9]\d{0,2}(?:,\d{2,3})*,\d{3})(?:\.\d{1,6})?$")
            .expect("number")
    });
    let text = text.trim();
    if !PLAIN.is_match(text) || text.chars().filter(char::is_ascii_digit).count() > 15 {
        return None;
    }
    text.replace(',', "").parse().ok()
}

// ---------------------------------------------------------------------------
// Text formats
// ---------------------------------------------------------------------------

/// Characters XML 1.0 cannot hold are dropped; the rest is escaped. Also safe
/// for HTML text and double-quoted attributes.
pub fn escape_xml(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\n' | '\t' => out.push(c),
            c if (c as u32) < 0x20 || matches!(c, '\u{fffe}' | '\u{ffff}') => {}
            c => out.push(c),
        }
    }
    out
}

/// Fields first, then each table under its name. A result that is only one
/// table becomes a plain table that other programs can load directly.
pub fn render_csv(results: &[DocumentResult]) -> String {
    let mut out = String::from("\u{feff}");
    let many = results.len() > 1;
    let mut first = true;
    let mut gap = |out: &mut String| {
        if !std::mem::take(&mut first) {
            out.push_str("\r\n");
        }
    };
    for result in results {
        if many {
            gap(&mut out);
            out.push_str(&csv_line(&["file", result.filename.as_str()]));
        }
        let texts: Vec<_> = result.texts().collect();
        if !texts.is_empty() {
            if !many {
                gap(&mut out);
            }
            out.push_str(&csv_line(&["field", "value"]));
            for (label, value) in &texts {
                out.push_str(&csv_line(&[*label, *value]));
            }
        }
        let alone = !many && texts.is_empty() && result.tables().count() == 1;
        for (label, table) in result.tables() {
            gap(&mut out);
            if !alone {
                out.push_str(&csv_line(&[label]));
            }
            out.push_str(&csv_line(&table.columns));
            for row in &table.rows {
                out.push_str(&csv_line(row));
            }
        }
    }
    out
}

pub fn render_json(results: &[DocumentResult]) -> String {
    let documents: Vec<Value> = results
        .iter()
        .map(|result| {
            let mut data = Map::new();
            for entry in &result.entries {
                let value = match &entry.value {
                    OutputValue::Text(text) if text.is_empty() => Value::Null,
                    OutputValue::Text(text) => Value::String(text.clone()),
                    OutputValue::Table(table) => Value::Array(
                        table
                            .rows
                            .iter()
                            .map(|row| {
                                Value::Object(
                                    table
                                        .columns
                                        .iter()
                                        .cloned()
                                        .zip(row.iter().cloned().map(Value::String))
                                        .collect(),
                                )
                            })
                            .collect(),
                    ),
                };
                // Two fields may share a name; neither may disappear.
                let mut key = entry.label.clone();
                let mut n = 2;
                while data.contains_key(&key) {
                    key = format!("{} ({n})", entry.label);
                    n += 1;
                }
                data.insert(key, value);
            }
            serde_json::json!({
                "file": result.filename,
                "review_status": result.review_status,
                "data": data,
            })
        })
        .collect();
    let value = match <[Value; 1]>::try_from(documents) {
        Ok([only]) => only,
        Err(documents) => Value::Array(documents),
    };
    serde_json::to_string_pretty(&value).unwrap_or_default()
}

pub fn render_xml(results: &[DocumentResult]) -> String {
    let mut out = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<documents>\n");
    for result in results {
        let _ = writeln!(
            out,
            "  <document file=\"{}\" review_status=\"{}\">",
            escape_xml(&result.filename),
            escape_xml(&result.review_status)
        );
        for entry in &result.entries {
            let name = escape_xml(&entry.label);
            match &entry.value {
                OutputValue::Text(text) => {
                    let _ = writeln!(
                        out,
                        "    <field name=\"{name}\">{}</field>",
                        escape_xml(text)
                    );
                }
                OutputValue::Table(table) => {
                    let _ = writeln!(out, "    <table name=\"{name}\">");
                    for row in &table.rows {
                        out.push_str("      <row>");
                        for (column, value) in table.columns.iter().zip(row) {
                            let _ = write!(
                                out,
                                "<cell name=\"{}\">{}</cell>",
                                escape_xml(column),
                                escape_xml(value)
                            );
                        }
                        out.push_str("</row>\n");
                    }
                    out.push_str("    </table>\n");
                }
            }
        }
        out.push_str("  </document>\n");
    }
    out.push_str("</documents>\n");
    out
}

pub fn render_html(results: &[DocumentResult]) -> String {
    let title = match results {
        [only] => escape_xml(&only.filename),
        _ => "Extracted data".to_string(),
    };
    let mut out = format!(
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<title>{title}</title>\n<style>body{{font-family:system-ui,sans-serif;margin:2rem;color:#1c1b22}}table{{border-collapse:collapse;margin:0 0 1.5rem}}th,td{{border:1px solid #c9c6d2;padding:.4rem .7rem;text-align:left;vertical-align:top;white-space:pre-wrap}}th{{background:#f1eff6}}</style>\n</head>\n<body>\n"
    );
    for result in results {
        let _ = writeln!(
            out,
            "<h1>{}</h1>\n<p>Review status: {}</p>",
            escape_xml(&result.filename),
            escape_xml(&result.review_status)
        );
        if result.texts().next().is_some() {
            out.push_str("<table>\n");
            for (label, value) in result.texts() {
                let _ = writeln!(
                    out,
                    "<tr><th scope=\"row\">{}</th><td>{}</td></tr>",
                    escape_xml(label),
                    escape_xml(value)
                );
            }
            out.push_str("</table>\n");
        }
        for (label, table) in result.tables() {
            let _ = write!(out, "<h2>{}</h2>\n<table>\n<tr>", escape_xml(label));
            for column in &table.columns {
                let _ = write!(out, "<th scope=\"col\">{}</th>", escape_xml(column));
            }
            out.push_str("</tr>\n");
            for row in &table.rows {
                out.push_str("<tr>");
                for value in row {
                    let _ = write!(out, "<td>{}</td>", escape_xml(value));
                }
                out.push_str("</tr>\n");
            }
            out.push_str("</table>\n");
        }
    }
    out.push_str("</body>\n</html>\n");
    out
}

/// Markdown viewers run HTML, so `<` is escaped along with table separators.
fn markdown_cell(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('|', "\\|")
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace(['\n', '\r'], "<br>")
}

pub fn render_markdown(results: &[DocumentResult]) -> String {
    let line = |cells: &[String]| {
        let cells: Vec<String> = cells.iter().map(|c| markdown_cell(c)).collect();
        format!("| {} |\n", cells.join(" | "))
    };
    let mut out = String::new();
    for result in results {
        let _ = write!(
            out,
            "# {}\n\nReview status: {}\n\n",
            markdown_cell(&result.filename),
            result.review_status
        );
        if result.texts().next().is_some() {
            out.push_str("| Field | Value |\n| --- | --- |\n");
            for (label, value) in result.texts() {
                out.push_str(&line(&[label.to_string(), value.to_string()]));
            }
            out.push('\n');
        }
        for (label, table) in result.tables() {
            let _ = write!(
                out,
                "## {}\n\n{}",
                markdown_cell(label),
                line(&table.columns)
            );
            let _ = writeln!(out, "|{}", " --- |".repeat(table.columns.len()));
            for row in &table.rows {
                out.push_str(&line(row));
            }
            out.push('\n');
        }
    }
    out
}

pub fn render_text(results: &[DocumentResult]) -> String {
    let mut out = String::new();
    for result in results {
        let _ = write!(
            out,
            "{}\nReview status: {}\n\n",
            result.filename, result.review_status
        );
        for (label, value) in result.texts() {
            let separator = if value.contains('\n') { "\n" } else { " " };
            let _ = writeln!(out, "{label}:{separator}{value}");
        }
        for (label, table) in result.tables() {
            let _ = write!(out, "\n{label}\n");
            let flat = |cells: &[String]| {
                cells
                    .iter()
                    .map(|c| c.replace(['\t', '\n', '\r'], " "))
                    .collect::<Vec<_>>()
                    .join("\t")
            };
            let _ = writeln!(out, "{}", flat(&table.columns));
            for row in &table.rows {
                let _ = writeln!(out, "{}", flat(row));
            }
        }
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn schedule() -> DocumentResult {
        DocumentResult {
            filename: "emi.pdf".into(),
            review_status: "Not reviewed".into(),
            entries: vec![
                Entry {
                    label: "Borrower".into(),
                    value: output_value("Asha <b>Rao</b> & Co"),
                },
                Entry {
                    label: "EMIs".into(),
                    value: output_value(
                        r#"[{"due":"2026-01-05","EMI":"1,234.50","balance":90},{"due":"2026-02-05","EMI":"=1+1","note":"a|b"}]"#,
                    ),
                },
            ],
        }
    }

    #[test]
    fn requests_choose_a_format() {
        use OutputFormat::*;
        for (request, expected) in [
            ("Borrower and EMI as an Excel file", Some(Xlsx)),
            (
                "invoice number, total. Give me the result in JSON",
                Some(Json),
            ),
            ("all transactions, export to csv", Some(Csv)),
            ("Convert this PDF to Excel", Some(Xlsx)),
            ("Read the Word document and return XML", Some(Xml)),
            ("Summarise the contract into a Word document", Some(Docx)),
            ("make a PDF with every EMI", Some(Pdf)),
            ("the schedule in PDF format", Some(Pdf)),
            ("spreadsheet output with one row per payment", Some(Xlsx)),
            ("save as plain text", Some(Text)),
            ("as markdown", Some(Markdown)),
            // These only describe the uploaded file or use ordinary words.
            ("the total shown in this PDF", None),
            ("the total amount in pdf", None),
            ("vendor from the attached PDF file", None),
            ("amount in words", None),
            ("borrower, loan account, EMI", None),
            ("word count and page count", None),
        ] {
            assert_eq!(requested_format(request), expected, "{request}");
        }
    }

    #[test]
    fn format_words_are_not_searched_for_as_fields() {
        for request in [
            "Employee name, joining date as an Excel file",
            "Employee name, joining date, and give me the data in JSON format",
            "Employee name, joining date. Export it to CSV",
        ] {
            let labels = crate::custom::requested_labels(&without_format(request));
            assert_eq!(labels, ["Employee name", "joining date"], "{request}");
        }
    }

    #[test]
    fn tables_keep_the_requested_column_order() {
        let result = schedule();
        let (_, table) = result.tables().next().unwrap();
        assert_eq!(table.columns, ["due", "EMI", "balance", "note"]);
        assert_eq!(table.rows[0], ["2026-01-05", "1,234.50", "90", ""]);
        assert_eq!(output_value("[draft]"), OutputValue::Text("[draft]".into()));
        assert_eq!(output_value("[]"), OutputValue::Text("[]".into()));
    }

    #[test]
    fn only_real_amounts_become_numbers() {
        assert_eq!(as_number("1,23,456.50"), Some(123_456.5));
        assert_eq!(as_number("-12.00"), Some(-12.0));
        for text in [
            "007",
            "1234567890123456",
            "2026-01-05",
            "1,2",
            "12%",
            "",
            "1e5",
            "+91",
        ] {
            assert_eq!(as_number(text), None, "{text}");
        }
    }

    #[test]
    fn text_formats_escape_untrusted_values() {
        let results = [schedule()];
        let csv = render_csv(&results);
        assert!(csv.contains("'=1+1"), "{csv}");
        assert!(
            csv.contains("\r\n\r\nEMIs\r\ndue,EMI,balance,note\r\n"),
            "{csv}"
        );
        let html = render_html(&results);
        assert!(html.contains("Asha &lt;b&gt;Rao&lt;/b&gt; &amp; Co"));
        assert!(render_xml(&results).contains("<cell name=\"EMI\">1,234.50</cell>"));
        assert!(render_markdown(&results).contains("a\\|b"));
        assert!(!render_markdown(&results).contains("<b>"));
        let json: Value = serde_json::from_str(&render_json(&results)).unwrap();
        assert_eq!(json["data"]["EMIs"][0]["due"], "2026-01-05");
        assert_eq!(json["review_status"], "Not reviewed");
        assert!(render_text(&results).contains("due\tEMI\tbalance\tnote"));
        assert_eq!(escape_xml("a\u{0}\u{b}b"), "ab");
    }

    #[test]
    fn a_lone_table_is_a_plain_csv_table() {
        let mut result = schedule();
        result.entries.remove(0);
        let csv = render_csv(&[result]);
        assert!(csv.starts_with("\u{feff}due,EMI,balance,note\r\n"), "{csv}");
    }
}
