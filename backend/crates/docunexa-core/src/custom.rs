//! User-directed extraction: turning a free-text request such as
//! "employee name, joining date and monthly salary" into reviewable fields.

use std::collections::HashSet;
use std::sync::OnceLock;

use regex::Regex;
use serde_json::Value;

use crate::models::{
    ConfidenceBasis, DocumentType, Extraction, FieldValue, Severity, ValidationIssue,
};
use crate::validation::{ValidationContext, ValidationReport, confidence_review_issues, validate};

/// Field keys for requested values never collide with canonical field keys.
pub const CUSTOM_PREFIX: &str = "custom.";
pub const MAX_INSTRUCTIONS_CHARS: usize = 2000;
pub const MAX_CUSTOM_FIELDS: usize = 100;
/// Requested values may be whole lists or tables, so they get more room than
/// the canonical single-line fields.
/// A 30-year EMI schedule is about 60,000 characters.
pub const MAX_CUSTOM_VALUE_CHARS: usize = 500_000;

pub fn is_custom_key(key: &str) -> bool {
    key.starts_with(CUSTOM_PREFIX)
}

/// A value the user asked for, in the order it was requested.
#[derive(Debug, Clone)]
pub struct CustomField {
    pub label: String,
    pub field: FieldValue,
}

/// Trims a request; blank requests mean "no request".
pub fn clean_instructions(raw: &str) -> Result<Option<String>, String> {
    let text = raw.replace("\r\n", "\n").replace('\0', "");
    let text = text.trim();
    if text.is_empty() {
        return Ok(None);
    }
    if text.chars().count() > MAX_INSTRUCTIONS_CHARS {
        return Err(format!(
            "Describe what to extract in at most {MAX_INSTRUCTIONS_CHARS} characters."
        ));
    }
    Ok(Some(text.to_string()))
}

/// Builds a stable, unique key for a label. Letters of any script are kept.
pub fn custom_key(label: &str, taken: &mut HashSet<String>) -> String {
    let mut slug = String::new();
    for c in label.to_lowercase().chars() {
        if c.is_alphanumeric() {
            slug.push(c);
        } else if !slug.is_empty() && !slug.ends_with('_') {
            slug.push('_');
        }
        if slug.chars().count() >= 80 {
            break;
        }
    }
    let slug = slug.trim_end_matches('_');
    let base = format!(
        "{CUSTOM_PREFIX}{}",
        if slug.is_empty() { "field" } else { slug }
    );
    let mut key = base.clone();
    let mut n = 2;
    while !taken.insert(key.clone()) {
        key = format!("{base}_{n}");
        n += 1;
    }
    key
}

/// Flattens a JSON value to the text stored for a field. Lists of plain values
/// become one line each; tables stay JSON so the UI can render them.
pub fn value_to_text(value: &Value) -> Option<String> {
    let text = match value {
        Value::Null => return None,
        Value::String(s) => s.trim().to_string(),
        Value::Bool(b) => if *b { "Yes" } else { "No" }.to_string(),
        Value::Number(n) => n.to_string(),
        Value::Array(items) if items.iter().any(|i| i.is_object() || i.is_array()) => {
            value.to_string()
        }
        Value::Array(items) => items
            .iter()
            .filter_map(value_to_text)
            .collect::<Vec<_>>()
            .join("\n"),
        Value::Object(map) if map.is_empty() => return None,
        Value::Object(_) => value.to_string(),
    };
    (!text.is_empty()).then_some(text)
}

/// `value_to_text` within `MAX_CUSTOM_VALUE_CHARS`. Tables lose whole rows, never
/// part of one, because half a JSON table cannot be read back. The flag says
/// that something was left out.
pub fn bounded_value(value: &Value) -> (Option<String>, bool) {
    let Some(text) = value_to_text(value) else {
        return (None, false);
    };
    if text.chars().count() <= MAX_CUSTOM_VALUE_CHARS {
        return (Some(text), false);
    }
    let table = value
        .as_array()
        .filter(|items| items.iter().any(|i| i.is_object() || i.is_array()));
    let Some(items) = table else {
        return (
            Some(text.chars().take(MAX_CUSTOM_VALUE_CHARS).collect()),
            true,
        );
    };
    let mut kept = String::from("[");
    let mut size = 2;
    for item in items {
        let row = item.to_string();
        size += row.chars().count() + 1;
        if size > MAX_CUSTOM_VALUE_CHARS {
            break;
        }
        if kept.len() > 1 {
            kept.push(',');
        }
        kept.push_str(&row);
    }
    kept.push(']');
    (Some(kept), true)
}

/// Splits a request into the individual labels it names. Used only by the
/// rule-based matcher; an AI provider receives the request verbatim. Remarks
/// between the labels ("not a person's name") are not labels.
pub fn requested_labels(instructions: &str) -> Vec<String> {
    static RE: OnceLock<[Regex; 7]> = OnceLock::new();
    let [lead, splitter, noise, bullet, aside, remark, tail] = RE.get_or_init(|| {
        [
            // "I need these values: ..."
            r"^\s*[^:,\n]{0,60}:\s+",
            r"(?i)[\n,;•]+|[.!?](?:\s+|$)|\s+and\s+",
            r"(?i)^(?:(?:please|can you|could you|i need|i want|extract|get|find|read|give me|show me|tell me|what is|what are|list|pull out|also|and|the|all|its|their|a|an)\s+)+",
            r"^\s*(?:[-*]|\d+[.)])\s*",
            // "(not the cashier)" explains; "(INR)" belongs to the label.
            r"\([^)]*\s[^)]*\)",
            r"(?i)^(?:not|never|no longer|don't|do not|but|if|when|where|which|that|who|because|since|so|as|or|only|just|use|using|make sure|ensure|ignore|skip|leave|write|return|put|in|into|from|with|without|for|is|are|it|this|these|they|there|should|must|e\.?g\.?|such as|like|i\.e\.?|every|each|whatever|usually|normally|printed|shown|written)\s",
            r"(?i)\s+(?:is|are|was|were|should|must|which|that|if|in the|on the|at the|from the|from this|from each|for the|for this|for each|for every|of this|of each|as printed|as shown|as written|printed|shown)\b.*$",
        ]
        .map(|pattern| Regex::new(pattern).expect("request regex"))
    });
    let without_lead = lead.replace(instructions, "");
    let without_asides = aside.replace_all(&without_lead, " ");
    let mut seen = HashSet::new();
    let labels: Vec<String> = splitter
        .split(&without_asides)
        .filter_map(|part| {
            let part = bullet.replace(part, "");
            let label = noise.replace(part.trim(), "");
            if remark.is_match(&label) {
                return None;
            }
            let label = tail.replace(&label, "");
            let label = label
                .trim_matches(|c: char| !c.is_alphanumeric() && c != '#' && c != ')')
                .to_string();
            let usable = !label.is_empty()
                && label.chars().count() <= 80
                && label.split_whitespace().count() <= MAX_LABEL_WORDS;
            (usable && seen.insert(label.to_lowercase())).then_some(label)
        })
        .take(MAX_CUSTOM_FIELDS)
        .collect();
    let request = instructions.trim();
    if labels.is_empty() && request.contains(char::is_alphanumeric) {
        // Nothing in it is a label, so the request itself is shown.
        let short: String = request.chars().take(80).collect();
        return vec![short.split_whitespace().collect::<Vec<_>>().join(" ")];
    }
    labels
}

/// Longer than any label on a document; more words are a sentence.
const MAX_LABEL_WORDS: usize = 8;

/// Rule-based answer to a request: finds `label: value` pairs whose label the
/// user named literally. It cannot interpret a request, so anything without a
/// literal match is reported as missing instead of being guessed.
pub fn match_labels(instructions: &str, pages: &[(u32, &str)]) -> Vec<CustomField> {
    let mut taken = HashSet::new();
    requested_labels(&crate::output::without_format(instructions))
        .into_iter()
        .map(|label| {
            let words = label
                .split_whitespace()
                .map(regex::escape)
                .collect::<Vec<_>>()
                .join(r"\s+");
            // A label starts a line or follows a column gap, and its value ends
            // at the next column gap.
            let found = Regex::new(&format!(
                r"(?im)(?:^|\s{{2,}}|[|\t])[ \t]*{words}[ \t]*[:=][ \t]*(\S.*?)[ \t]*(?:[ \t]{{2,}}|\||$)"
            ))
            .ok()
            .and_then(|re| {
                pages.iter().find_map(|(page, text)| {
                    re.captures(text)
                        .map(|c| (*page, c[1].to_string(), c[0].trim().to_string()))
                })
            });
            let (page, value, evidence) = match found {
                Some((page, value, evidence)) => (Some(page as i32), Some(value), Some(evidence)),
                None => (None, None, None),
            };
            CustomField {
                field: FieldValue {
                    field_key: custom_key(&label, &mut taken),
                    original_value: value.clone(),
                    confidence: value.as_ref().map(|_| 0.7),
                    confidence_basis: if value.is_some() {
                        ConfidenceBasis::Heuristic
                    } else {
                        ConfidenceBasis::Unavailable
                    },
                    current_value: value,
                    source_page: page,
                    evidence,
                },
                label,
            }
        })
        .collect()
}

/// Whether a document should be judged by the invoice rules. A CV or contract
/// uploaded with a request must not be flagged for lacking a currency.
fn is_general_document(doc_type: DocumentType, has_request: bool) -> bool {
    has_request && matches!(doc_type, DocumentType::Other | DocumentType::Unknown)
}

/// Canonical fields worth storing. For general documents only the ones that
/// were actually found are kept, so empty invoice fields do not drown the
/// requested values.
pub fn relevant_canonical_fields(
    fields: Vec<FieldValue>,
    doc_type: DocumentType,
    has_request: bool,
) -> Vec<FieldValue> {
    if !is_general_document(doc_type, has_request) {
        return fields;
    }
    fields
        .into_iter()
        .filter(|f| f.field_key == "document_type" || f.current_value.is_some())
        .collect()
}

/// Full validation for a document: financial rules where they apply, plus
/// confidence and completeness checks for requested values.
pub fn validate_document(
    extraction: &Extraction,
    fields: &[FieldValue],
    labels: &std::collections::HashMap<String, String>,
    has_request: bool,
    ctx: &ValidationContext<'_>,
) -> ValidationReport {
    let general = is_general_document(extraction.document_type, has_request);
    let mut report = if general {
        ValidationReport::default()
    } else {
        validate(extraction, ctx)
    };
    report.issues.extend(
        confidence_review_issues(fields, ctx.settings)
            .into_iter()
            .filter(|i| !general || i.field_key.as_deref().is_some_and(is_custom_key)),
    );
    for field in fields.iter().filter(|f| is_custom_key(&f.field_key)) {
        if field
            .current_value
            .as_deref()
            .is_none_or(|v| v.trim().is_empty())
        {
            let label = labels
                .get(&field.field_key)
                .map_or(field.field_key.as_str(), String::as_str);
            report.issues.push(ValidationIssue::failed(
                "REQ_REQUESTED_MISSING",
                Some(&field.field_key),
                Severity::Warning,
                format!("\"{label}\" was requested but has no value yet."),
            ));
        }
    }
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ValidationSettings;
    use chrono::NaiveDate;
    use serde_json::json;
    use std::collections::HashMap;

    #[test]
    fn requests_are_split_into_labels() {
        assert_eq!(
            requested_labels("Please extract the employee name, joining date and monthly salary."),
            ["employee name", "joining date", "monthly salary"]
        );
        assert_eq!(
            requested_labels("- Policy number\n- Insured name\n- policy number"),
            ["Policy number", "Insured name"]
        );
        assert_eq!(
            requested_labels(
                "Give me the shop name (the business, not a person's name), receipt date, and total amount from the receipt. If a value is missing, leave it empty."
            ),
            ["shop name", "receipt date", "total amount"]
        );
        assert_eq!(
            requested_labels("shop name, not a person's name, receipt date as printed"),
            ["shop name", "receipt date"]
        );
        assert_eq!(
            requested_labels("I need these: vendor, total"),
            ["vendor", "total"]
        );
        assert_eq!(
            requested_labels("Amount (INR), Invoice no. and date").len(),
            3
        );
        assert_eq!(
            requested_labels("which of these people should be paid first").len(),
            1,
            "a question stays whole"
        );
    }

    #[test]
    fn keys_are_unique_and_keep_any_script() {
        let mut taken = HashSet::new();
        assert_eq!(
            custom_key("Employee  Name", &mut taken),
            "custom.employee_name"
        );
        assert_eq!(
            custom_key("employee-name", &mut taken),
            "custom.employee_name_2"
        );
        assert_eq!(
            custom_key("नाम", &mut taken).split('.').next(),
            Some("custom")
        );
        assert_eq!(custom_key("!!", &mut taken), "custom.field");
    }

    #[test]
    fn literal_labels_match_with_page_and_evidence() {
        let pages = [
            (1, "Offer letter\nEmployee Name: Asha Rao    Grade: 7"),
            (2, "Joining date : 2026-04-01\n"),
        ];
        let found = match_labels("employee name, joining date, notice period", &pages);
        assert_eq!(found[0].field.current_value.as_deref(), Some("Asha Rao"));
        assert_eq!(found[1].field.current_value.as_deref(), Some("2026-04-01"));
        assert_eq!(found[1].field.source_page, Some(2));
        assert_eq!(found[2].field.current_value, None, "never guessed");
    }

    #[test]
    fn json_values_flatten_to_text() {
        assert_eq!(value_to_text(&json!(["a", 2])).as_deref(), Some("a\n2"));
        assert_eq!(value_to_text(&json!("  ")), None);
        assert_eq!(value_to_text(&json!([])), None);
        assert_eq!(
            value_to_text(&json!([{"a": 1}])).as_deref(),
            Some(r#"[{"a":1}]"#)
        );
    }

    #[test]
    fn instructions_are_bounded() {
        assert_eq!(clean_instructions("  \n "), Ok(None));
        assert!(clean_instructions(&"x".repeat(MAX_INSTRUCTIONS_CHARS + 1)).is_err());
    }

    #[test]
    fn general_documents_skip_invoice_rules_but_report_missing_requests() {
        let settings = ValidationSettings::default();
        let ctx = ValidationContext {
            settings: &settings,
            today: NaiveDate::from_ymd_opt(2026, 12, 1).unwrap(),
        };
        let fields: Vec<FieldValue> = match_labels("Name, Email", &[(1, "Name: Asha")])
            .into_iter()
            .map(|c| c.field)
            .collect();
        let labels = HashMap::from([("custom.email".to_string(), "Email".to_string())]);
        let report = validate_document(&Extraction::default(), &fields, &labels, true, &ctx);
        assert_eq!(report.issues.len(), 1, "{:?}", report.issues);
        assert_eq!(report.issues[0].rule_id, "REQ_REQUESTED_MISSING");
        assert!(report.issues[0].message.contains("Email"));

        // Invoices keep their arithmetic checks even when a request is present.
        let invoice = Extraction {
            document_type: DocumentType::SupplierInvoice,
            ..Default::default()
        };
        assert!(
            validate_document(&invoice, &[], &labels, true, &ctx)
                .issues
                .iter()
                .any(|i| i.rule_id == "REQ_FIELD_MISSING")
        );
    }

    #[test]
    fn long_tables_are_cut_between_rows() {
        let rows: Vec<Value> = (0..20_000)
            .map(|n| serde_json::json!({"no": n, "principal": "12,345.67", "note": "ä".repeat(10)}))
            .collect();
        let (text, cut) = bounded_value(&Value::Array(rows));
        let text = text.unwrap();
        assert!(cut && text.chars().count() <= MAX_CUSTOM_VALUE_CHARS);
        let kept: Vec<Value> = serde_json::from_str(&text).unwrap();
        assert!(kept.len() > 5_000);
        assert_eq!(
            bounded_value(&serde_json::json!("short")),
            (Some("short".into()), false)
        );
    }
}
