//! Turns approved documents into training data, and compares the background
//! model with the live one on documents a person has approved.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use anyhow::{Context, Result, bail};
use docunexa_core::duplicates::normalize_key;
use docunexa_core::extraction::{
    extraction_from_json, field_to_string, normalize_extraction, parse_amount,
};
use docunexa_core::models::Extraction;
use regex::Regex;
use rust_decimal::Decimal;
use serde_json::{Value, json};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::providers::{PROMPT_VERSION, chat_messages};
use crate::storage::sha256_hex;

/// The rules extractor is our own code, so its drafts can always be used.
const RULES_PROVIDER: &str = "deterministic-rules-v1";

/// Longer documents would be cut off, and the answer could be in the missing part.
const MAX_TRAINING_CHARS: usize = 60_000;

/// The fields a model has to get right before it can replace the live one.
pub const CRITICAL_FIELDS: [&str; 6] = [
    "vendor_name",
    "document_number",
    "document_date",
    "currency",
    "tax_amount",
    "total_amount",
];

pub struct ExportOptions {
    pub name: String,
    /// None builds a dataset for the shared model.
    pub workspace_id: Option<Uuid>,
    /// Models whose answers you are allowed to train on. Documents drafted by
    /// any other model are left out, even though a person approved them.
    pub teacher_models: Vec<String>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct ExportSummary {
    pub exported: BTreeMap<&'static str, usize>,
    pub vendors: usize,
    pub skipped: BTreeMap<String, usize>,
}

#[derive(FromRow)]
struct ApprovedRow {
    id: Uuid,
    provider: Option<String>,
    provider_model: Option<String>,
    extracted_data: Option<Value>,
    text_content: Option<String>,
    has_request: bool,
}

/// Vendors keep the same split in every dataset, so a vendor the model is
/// tested on is never one an earlier version was trained on.
pub fn split_for(group: &str) -> &'static str {
    let digest = sha256_hex(group.as_bytes());
    match u32::from_str_radix(&digest[..8], 16).unwrap_or(0) % 100 {
        0..80 => "train",
        80..90 => "validation",
        _ => "test",
    }
}

fn vendor_group(vendor: Option<&str>, document_id: Uuid) -> String {
    match vendor.map(normalize_key) {
        Some(key) if !key.is_empty() => key,
        _ => format!("document:{document_id}"),
    }
}

/// Hides contact and bank details. They are not needed to read an invoice, and
/// a trained model can repeat what it saw.
pub fn mask(text: &str) -> String {
    static RULES: OnceLock<Vec<(Regex, &'static str)>> = OnceLock::new();
    let rules = RULES.get_or_init(|| {
        [
            (r"(?i)[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", "[EMAIL]"),
            (
                r"\b[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b",
                "[ACCOUNT]",
            ),
            (
                r"(?i)\b(iban|(?:bank )?(?:account|acct|a/c)(?: ?(?:no|number|num|#))?\.?|ifsc(?: code)?|swift(?:/bic)?(?: code)?|bic|sort code|routing(?: (?:no|number))?\.?|upi(?: id)?)(\s*[:#-]\s*|\s+)[a-z0-9@./-]*[0-9][a-z0-9@./-]*(?: [0-9]{2,})*",
                "$1$2[ACCOUNT]",
            ),
            (
                r"(?i)\b(tel|telephone|phone|ph|mobile|mob|cell|fax|whatsapp)(\s*(?:no|number)?\s*[.:#]*\s*)\+?[0-9(][0-9()\s./-]{6,18}[0-9]",
                "$1$2[PHONE]",
            ),
            (
                r"\+[0-9]{1,3}[ .-]?(?:\(?[0-9]{2,5}\)?[ .-]?){2,4}[0-9]{2,4}\b",
                "[PHONE]",
            ),
        ]
        .into_iter()
        .map(|(pattern, to)| (Regex::new(pattern).expect("mask pattern"), to))
        .collect()
    });
    rules.iter().fold(text.to_string(), |text, (pattern, to)| {
        pattern.replace_all(&text, *to).into_owned()
    })
}

fn mask_json(value: Value) -> Value {
    match value {
        Value::String(s) => Value::String(mask(&s)),
        Value::Array(items) => Value::Array(items.into_iter().map(mask_json).collect()),
        Value::Object(map) => {
            Value::Object(map.into_iter().map(|(k, v)| (k, mask_json(v))).collect())
        }
        other => other,
    }
}

fn contains_amount(text: &str, amount: Decimal) -> bool {
    static NUMBER: OnceLock<Regex> = OnceLock::new();
    NUMBER
        .get_or_init(|| Regex::new(r"[0-9][0-9.,]*").expect("number pattern"))
        .find_iter(text)
        .filter_map(|m| parse_amount(m.as_str().trim_end_matches(['.', ','])))
        .any(|found| found == amount.abs())
}

/// Builds one training example, or says why the document cannot be one.
/// An answer that is not in the text would teach the model to make things up.
fn build_example(text: &str, target: Value) -> Result<(Value, Value), &'static str> {
    let text = mask(text);
    if text.chars().nth(MAX_TRAINING_CHARS).is_some() {
        return Err("too long to train on");
    }
    let target = mask_json(target);
    let extraction: Extraction =
        serde_json::from_value(target.clone()).map_err(|_| "saved answer could not be read")?;
    let (Some(number), Some(total)) = (&extraction.document_number, extraction.total_amount) else {
        return Err("no document number or total");
    };
    if !normalize_key(&text).contains(&normalize_key(number)) {
        return Err("document number is not in the text");
    }
    if !contains_amount(&text, total) {
        return Err("total is not in the text");
    }
    let input = json!({
        "messages": chat_messages(&text, None, MAX_TRAINING_CHARS),
        "prompt_version": PROMPT_VERSION,
    });
    Ok((input, target))
}

/// Saves a frozen dataset and returns it as JSON Lines.
pub async fn export_dataset(
    pool: &PgPool,
    options: &ExportOptions,
) -> Result<(ExportSummary, String)> {
    let mut tx = pool.begin().await?;
    let rows = sqlx::query_as::<_, ApprovedRow>(
        "SELECT d.id, d.provider, d.provider_model, d.extracted_data, t.text_content,
                d.extraction_instructions IS NOT NULL AS has_request
         FROM documents d
         JOIN workspaces w ON w.id = d.workspace_id AND NOT w.is_demo
         JOIN workspace_ai_consent c ON c.workspace_id = d.workspace_id
         LEFT JOIN document_texts t ON t.document_id = d.id
         WHERE d.review_status = 'approved'
           AND CASE WHEN $1::uuid IS NULL THEN c.training_scope = 'shared_model'
                    ELSE d.workspace_id = $1 AND c.training_scope <> 'none' END
         ORDER BY d.approved_at, d.id
         FOR SHARE OF c",
    )
    .bind(options.workspace_id)
    .fetch_all(&mut *tx)
    .await?;

    let dataset_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO training_datasets (id, name, task, workspace_id)
         VALUES ($1, $2, 'extraction', $3)",
    )
    .bind(dataset_id)
    .bind(&options.name)
    .bind(options.workspace_id)
    .execute(&mut *tx)
    .await
    .with_context(|| {
        format!(
            "could not create dataset {:?}; names must be new",
            options.name
        )
    })?;

    let mut summary = ExportSummary::default();
    let mut vendors = std::collections::HashSet::new();
    let mut lines = String::new();
    for row in rows {
        let mut skip = |reason: String| *summary.skipped.entry(reason).or_default() += 1;
        // The person checked the values they asked for, not the standard ones.
        if row.has_request {
            skip("has a typed extraction request".into());
            continue;
        }
        let allowed = row.provider.as_deref() == Some(RULES_PROVIDER)
            || row
                .provider_model
                .as_ref()
                .is_some_and(|m| options.teacher_models.contains(m));
        if !allowed {
            skip(format!(
                "drafted by {}, which is not a listed teacher model",
                row.provider_model.as_deref().unwrap_or("an unknown model")
            ));
            continue;
        }
        let (Some(text), Some(target)) = (row.text_content, row.extracted_data) else {
            skip("no saved text".into());
            continue;
        };
        let vendor = target["vendor"]["name"].as_str().map(str::to_string);
        let (input, target) = match build_example(&text, target) {
            Ok(example) => example,
            Err(reason) => {
                skip(reason.into());
                continue;
            }
        };
        let group = vendor_group(vendor.as_deref(), row.id);
        let split = split_for(&group);
        sqlx::query(
            "INSERT INTO training_examples
             (id, dataset_id, document_id, example_key, split_group, split, input, target)
             VALUES ($1, $2, $3, 'extraction', $4, $5, $6, $7)",
        )
        .bind(Uuid::new_v4())
        .bind(dataset_id)
        .bind(row.id)
        .bind(&group)
        .bind(split)
        .bind(&input)
        .bind(&target)
        .execute(&mut *tx)
        .await?;
        lines.push_str(&serde_json::to_string(&json!({
            "group": group, "split": split, "messages": input["messages"], "answer": target,
        }))?);
        lines.push('\n');
        *summary.exported.entry(split).or_default() += 1;
        vendors.insert(group);
    }
    summary.vendors = vendors.len();
    if summary.exported.is_empty() {
        // Dropping the transaction leaves no empty dataset behind.
        bail!(
            "no document can be exported; skipped: {:?}. Check that workspaces allow training.",
            summary.skipped
        );
    }
    tx.commit().await?;
    Ok((summary, lines))
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct ModelScore {
    pub documents: usize,
    pub failed: usize,
    /// Correct answers for each critical field, in CRITICAL_FIELDS order.
    pub correct: [usize; CRITICAL_FIELDS.len()],
    pub all_correct: usize,
}

#[derive(Debug, Default, Clone)]
pub struct Comparison {
    /// Scores on every compared document.
    pub all: (ModelScore, ModelScore),
    /// Only vendors that never appear in training data.
    pub unseen_vendors: (ModelScore, ModelScore),
}

#[derive(FromRow)]
struct ComparisonRow {
    id: Uuid,
    model_name: String,
    status: String,
    raw_output: Option<Value>,
    extracted_data: Value,
    first_answers: Value,
}

fn same_answer(key: &str, a: Option<&str>, b: Option<&str>) -> bool {
    let clean = |v: Option<&str>| {
        v.map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string)
    };
    match (clean(a), clean(b)) {
        (None, None) => true,
        (Some(a), Some(b)) => match key {
            "vendor_name" | "document_number" => normalize_key(&a) == normalize_key(&b),
            _ => a.eq_ignore_ascii_case(&b),
        },
        _ => false,
    }
}

type Answers = [Option<String>; CRITICAL_FIELDS.len()];

fn add_score(score: &mut ModelScore, answers: Option<&Answers>, truth: &Answers) {
    score.documents += 1;
    let Some(answers) = answers else {
        score.failed += 1;
        return;
    };
    let mut all = true;
    for (i, key) in CRITICAL_FIELDS.iter().enumerate() {
        let same = same_answer(key, answers[i].as_deref(), truth[i].as_deref());
        score.correct[i] += usize::from(same);
        all &= same;
    }
    score.all_correct += usize::from(all);
}

/// Scores the live extractor's first answers and each background model against
/// the approved values. Documents a model was trained on are left out. In each
/// pair the live extractor comes first.
pub async fn compare_models(pool: &PgPool, days: i32) -> Result<BTreeMap<String, Comparison>> {
    let rows = sqlx::query_as::<_, ComparisonRow>(
        "SELECT DISTINCT ON (r.document_id, r.model_name)
                d.id, r.model_name, r.status, r.raw_output, d.extracted_data,
                (SELECT jsonb_object_agg(f.field_key, f.original_value)
                 FROM document_fields f WHERE f.document_id = d.id) AS first_answers
         FROM extraction_runs r JOIN documents d ON d.id = r.document_id
         WHERE r.is_shadow AND r.status <> 'running' AND r.model_name IS NOT NULL
           AND d.review_status = 'approved' AND d.extracted_data IS NOT NULL
           AND d.extraction_instructions IS NULL
           AND d.approved_at > now() - $1 * interval '1 day'
           AND EXISTS (SELECT 1 FROM document_fields f WHERE f.document_id = d.id)
           AND NOT EXISTS (SELECT 1 FROM training_examples e
                           WHERE e.document_id = d.id AND e.split = 'train')
         ORDER BY r.document_id, r.model_name, r.started_at DESC",
    )
    .bind(days)
    .fetch_all(pool)
    .await?;

    let mut result: BTreeMap<String, Comparison> = BTreeMap::new();
    for row in rows {
        let truth: Extraction = serde_json::from_value(row.extracted_data)
            .with_context(|| format!("document {} has unreadable approved values", row.id))?;
        let answers = |e: &Extraction| CRITICAL_FIELDS.map(|key| field_to_string(e, key));
        let live = CRITICAL_FIELDS.map(|key| row.first_answers[key].as_str().map(str::to_string));
        let background = row
            .raw_output
            .filter(|_| row.status == "succeeded")
            .map(|raw| {
                let mut e = extraction_from_json(&raw);
                normalize_extraction(&mut e);
                answers(&e)
            });
        let group = vendor_group(truth.vendor.name.as_deref(), row.id);
        let truth = answers(&truth);
        let entry = result.entry(row.model_name).or_default();
        let mut sets = vec![&mut entry.all];
        if split_for(&group) == "test" {
            sets.push(&mut entry.unseen_vendors);
        }
        for (live_score, shadow_score) in sets {
            add_score(live_score, Some(&live), &truth);
            add_score(shadow_score, background.as_ref(), &truth);
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masking_hides_contact_and_bank_details_only() {
        let text = "Northwind Supply\nInvoice No: INV-2026-0042\nDate: 2026-09-01\n\
            Email: billing@northwind.co.in\nPhone: +91 98765 43210\nTel. 080-2345 6789\n\
            Bank Account No: 50100234567890\nIFSC: HDFC0001234\nIBAN DE89 3704 0044 0532 0130 00\n\
            GSTIN: 29ABCDE1234F1Z5\nAccounting services 2 500.00 1000.00\nTotal: 1,08,000.00 INR";
        let masked = mask(text);
        for gone in [
            "billing@",
            "98765",
            "2345",
            "50100234567890",
            "HDFC",
            "3704",
        ] {
            assert!(!masked.contains(gone), "{gone} is still in:\n{masked}");
        }
        for kept in [
            "INV-2026-0042",
            "2026-09-01",
            "29ABCDE1234F1Z5",
            "Accounting services 2 500.00 1000.00",
            "1,08,000.00 INR",
        ] {
            assert!(masked.contains(kept), "{kept} was lost from:\n{masked}");
        }
    }

    #[test]
    fn examples_need_answers_that_are_in_the_text() {
        let answer = |number: &str, total: &str| {
            json!({"document_type": "receipt", "document_number": number, "document_date": null,
                   "due_date": null, "currency": "USD", "subtotal": null, "tax_amount": null,
                   "total_amount": total, "purchase_order_number": null, "payment_terms": null,
                   "notes": "mail a@b.com"})
        };
        let text = "Invoice INV 9\nTotal 1,108.00";
        let (input, target) = build_example(text, answer("inv-9", "1108.0000")).unwrap();
        assert_eq!(input["messages"][0]["role"], "system");
        assert!(
            input["messages"][1]["content"]
                .as_str()
                .unwrap()
                .contains("INV 9")
        );
        assert_eq!(target["notes"], "mail [EMAIL]");
        assert!(build_example(text, answer("INV-8", "1108.00")).is_err());
        assert!(build_example(text, answer("INV-9", "108.00")).is_err());
    }

    #[test]
    fn splits_are_stable_and_roughly_80_10_10() {
        let count = |name| {
            (0..2000)
                .filter(|i| split_for(&format!("v{i}")) == name)
                .count()
        };
        assert!((1500..1700).contains(&count("train")));
        assert!((140..260).contains(&count("validation")));
        assert!((140..260).contains(&count("test")));
        assert_eq!(split_for("acme"), split_for("acme"));
    }
}
