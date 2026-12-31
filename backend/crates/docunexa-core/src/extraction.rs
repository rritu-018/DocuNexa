use std::sync::OnceLock;

use chrono::{Datelike, NaiveDate};
use regex::Regex;
use rust_decimal::Decimal;
use serde_json::Value;

use crate::models::{ConfidenceBasis, DocumentType, Extraction, FieldValue, LineItem, Party};

/// Goes by the document's title: the type named first wins, so an invoice that
/// mentions a purchase order or a receipt further down is still an invoice.
/// "Purchase order number" is a reference to another document, not a title, and
/// only counts when nothing else names a type.
pub fn classify(text: &str) -> DocumentType {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(
            r"(?i)((?:on|upon|of)\s+receipt|credit\s+(?:note|memo)|purchase\s+order|receipt|invoice)(\s*(?:number|no\b|#|:))?",
        )
        .expect("document type regex")
    });
    let mut reference = None;
    let mut title = None;
    for caps in re.captures_iter(text) {
        let name = caps[1].to_lowercase();
        // "Due on receipt" is a payment term, not a title.
        if name.starts_with(['o', 'u']) {
            continue;
        }
        if name.starts_with("purchase") && caps.get(2).is_some() {
            reference = Some(name);
            continue;
        }
        title = Some(name);
        break;
    }
    let Some(name) = title.or(reference) else {
        return DocumentType::Unknown;
    };
    if name.starts_with("credit") {
        DocumentType::CreditNote
    } else if name.starts_with("purchase") {
        DocumentType::PurchaseOrder
    } else if name == "receipt" {
        DocumentType::Receipt
    } else {
        let lower = text.to_lowercase();
        if lower.contains("sales invoice") || lower.contains("tax invoice") {
            DocumentType::SalesInvoice
        } else {
            DocumentType::SupplierInvoice
        }
    }
}

/// The ISO 4217 codes in use. The one list for documents, corrections,
/// validation and settings.
pub const CURRENCY_CODES: &[&str] = &[
    "AED", "AFN", "ALL", "AMD", "AOA", "ARS", "AUD", "AWG", "AZN", "BAM", "BBD", "BDT", "BGN",
    "BHD", "BIF", "BMD", "BND", "BOB", "BRL", "BSD", "BTN", "BWP", "BYN", "BZD", "CAD", "CDF",
    "CHF", "CLP", "CNY", "COP", "CRC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP",
    "ERN", "ETB", "EUR", "FJD", "FKP", "GBP", "GEL", "GHS", "GIP", "GMD", "GNF", "GTQ", "GYD",
    "HKD", "HNL", "HTG", "HUF", "IDR", "ILS", "INR", "IQD", "IRR", "ISK", "JMD", "JOD", "JPY",
    "KES", "KGS", "KHR", "KMF", "KPW", "KRW", "KWD", "KYD", "KZT", "LAK", "LBP", "LKR", "LRD",
    "LSL", "LYD", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MRU", "MUR", "MVR", "MWK",
    "MXN", "MYR", "MZN", "NAD", "NGN", "NIO", "NOK", "NPR", "NZD", "OMR", "PAB", "PEN", "PGK",
    "PHP", "PKR", "PLN", "PYG", "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR", "SDG",
    "SEK", "SGD", "SHP", "SLE", "SOS", "SRD", "SSP", "STN", "SVC", "SYP", "SZL", "THB", "TJS",
    "TMT", "TND", "TOP", "TRY", "TTD", "TWD", "TZS", "UAH", "UGX", "USD", "UYU", "UZS", "VES",
    "VND", "VUV", "WST", "XAF", "XCD", "XOF", "XPF", "YER", "ZAR", "ZMW",
];

/// Codes that are also words found on receipts ("BUY ALL 3", "SDN BHD"). In
/// running text they only count next to an amount with decimals.
const WORD_CODES: [&str; 13] = [
    "ALL", "BAM", "BHD", "COP", "CUP", "GEL", "LAK", "MAD", "MOP", "PEN", "SOS", "TOP", "TRY",
];

/// Signs that belong to one currency only. A bare `$` or `¥` is shared by
/// several, so it never decides one. Longer signs come first.
const CURRENCY_SIGNS: [(&str, &str); 17] = [
    (r"US\s?\$", "USD"),
    (r"HK\s?\$", "HKD"),
    (r"NZ\s?\$", "NZD"),
    (r"A\s?\$", "AUD"),
    (r"C\s?\$", "CAD"),
    (r"S\s?\$", "SGD"),
    (r"R\s?\$", "BRL"),
    (r"Rs\.?", "INR"),
    (r"RM", "MYR"),
    (r"Dhs?\.?", "AED"),
    ("₹", "INR"),
    ("€", "EUR"),
    ("£", "GBP"),
    ("₱", "PHP"),
    ("₩", "KRW"),
    ("₫", "VND"),
    ("฿", "THB"),
];

/// The known code for what a document, an AI or a person wrote: `usd`, `₹`,
/// `Rs.`. `None` for anything that is not a real currency.
pub fn currency_code(input: &str) -> Option<&'static str> {
    let s = input.trim();
    if let Some(code) = CURRENCY_CODES.iter().find(|c| c.eq_ignore_ascii_case(s)) {
        return Some(code);
    }
    static RE: OnceLock<Vec<(Regex, &'static str)>> = OnceLock::new();
    RE.get_or_init(|| {
        CURRENCY_SIGNS
            .iter()
            .map(|(sign, code)| {
                let re = Regex::new(&format!("(?i)^(?:{sign})$")).expect("currency sign regex");
                (re, *code)
            })
            .collect()
    })
    .iter()
    .find(|(re, _)| re.is_match(s))
    .map(|(_, code)| *code)
}

/// The currency a text names: a labelled one, then one written beside an
/// amount, then a code standing alone.
fn find_currency(text: &str) -> Option<String> {
    static RE: OnceLock<[Regex; 3]> = OnceLock::new();
    let [labelled, beside, alone] = RE.get_or_init(|| {
        let codes = CURRENCY_CODES.join("|");
        let plain = CURRENCY_CODES
            .iter()
            .filter(|c| !WORD_CODES.contains(c))
            .copied()
            .collect::<Vec<_>>()
            .join("|");
        let words = WORD_CODES.join("|");
        let signs = CURRENCY_SIGNS.map(|(sign, _)| sign).join("|");
        [
            format!(r"(?i)\bcurrency\s*[:=]?\s*\(?({codes}|{signs})(?:\W|$)"),
            format!(
                r"(?:^|[^\p{{L}}])({plain}|{signs})[ \t]?[-(]?[ \t]?[0-9]|[0-9][ \t]?({plain}|₹|€|£|₱|₩|₫|฿)(?:[^\p{{L}}]|$)|\b({words})[ \t]?[0-9][0-9,]*\.[0-9]{{2,3}}\b|\b[0-9][0-9,]*\.[0-9]{{2,3}}[ \t]?({words})\b|\(\s*({plain}|RM|Rs\.?|₹|€|£)\s*\)"
            ),
            format!(r"\b({plain})\b|(₹|€|£)"),
        ]
        .map(|pattern| Regex::new(&pattern).expect("currency regex"))
    });
    [labelled, beside, alone].iter().find_map(|re| {
        let caps = re.captures(text)?;
        let found = caps.iter().skip(1).flatten().next()?;
        currency_code(found.as_str()).map(str::to_string)
    })
}

/// Regex to parse line item format: "item description | quantity | unit_price | line_total"
pub const LINE_ITEM_RE: &str = r"^\s*(?:item|line)?\s*[:\-]?\s*(.+?)\s*\|\s*([0-9][0-9.,]*)\s*\|\s*([0-9][0-9.,]*)\s*\|\s*([0-9][0-9.,]*)\s*$";

fn line_item_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(LINE_ITEM_RE).expect("line item regex"))
}

/// At least two decimals, and every further one the document has.
pub fn money_text(value: Decimal) -> String {
    let value = value.normalize();
    format!("{value:.*}", value.scale().max(2) as usize)
}

/// Parse a money string without ever using floating point. Returns `None`
/// rather than guessing when the value is not a single well-formed number.
pub fn parse_amount(input: &str) -> Option<Decimal> {
    let mut s = input.trim().to_string();
    if s.is_empty() {
        return None;
    }
    // Typographic minus signs and the spaces some countries group digits with.
    s = s
        .replace(['−', '–'], "-")
        .replace(['\u{a0}', '\u{202f}', '\u{2009}'], " ");
    let mut negative = false;
    if s.starts_with('(') && s.ends_with(')') {
        negative = true;
        s = s[1..s.len() - 1].to_string();
    }
    if s.to_lowercase().ends_with(" cr") {
        negative = true;
        s.truncate(s.len() - 3);
    }

    // "Rs. 1,500/-" is how whole rupees are written.
    static PARTS: OnceLock<[Regex; 4]> = OnceLock::new();
    let [whole, before, after, spaced] = PARTS.get_or_init(|| {
        let names = format!(
            "{}|{}",
            CURRENCY_SIGNS.map(|(sign, _)| sign).join("|"),
            CURRENCY_CODES.join("|")
        );
        [
            r"\s*/\s*[-=]+\s*$".to_string(),
            format!(r"(?i)^\s*([-+]?)\s*(?:{names}|[$¥])\s*"),
            format!(r"(?i)\s*(?:{names}|[$¥])\s*$"),
            r"[0-9]\s+[0-9]".to_string(),
        ]
        .map(|pattern| Regex::new(&pattern).expect("amount regex"))
    });
    let s = whole.replace(s.trim(), "");
    let s = before.replace(&s, "$1");
    // Twice: "INR ₹500" and "$45.00 USD" name the currency two times.
    let s = before.replace(&s, "$1");
    let s = after.replace(&s, "");
    let s = s.trim();
    if spaced.is_match(s) && !spaces_group_thousands(s) {
        return None;
    }

    let mut cleaned: String = s.chars().filter(|c| !c.is_whitespace()).collect();
    // Reject prose: only digits and separators (plus a leading sign) may remain.
    if !cleaned
        .chars()
        .all(|c| c.is_ascii_digit() || c == '.' || c == ',' || c == '-' || c == '+')
    {
        return None;
    }
    if cleaned.starts_with('-') {
        negative = true;
        cleaned.remove(0);
    } else if cleaned.starts_with('+') {
        cleaned.remove(0);
    }
    if cleaned.is_empty() || !cleaned.chars().any(|c| c.is_ascii_digit()) {
        return None;
    }

    let dots = cleaned.matches('.').count();
    let commas = cleaned.matches(',').count();
    if dots > 0 && commas > 0 {
        // The rightmost separator is the decimal separator; the other is grouping.
        let last_dot = cleaned.rfind('.').unwrap_or(0);
        let last_comma = cleaned.rfind(',').unwrap_or(0);
        if last_comma > last_dot {
            cleaned = cleaned.replace('.', "").replace(',', ".");
        } else {
            cleaned = cleaned.replace(',', "");
        }
    } else if commas > 0 {
        if commas == 1 {
            let (before, after) = cleaned.split_once(',').unwrap_or((&cleaned, ""));
            // Nobody groups thousands after a lone zero, so 0,125 is a decimal.
            if after.len() <= 2 || before == "0" {
                cleaned = cleaned.replace(',', ".");
            } else if after.len() == 3 {
                cleaned = cleaned.replace(',', "");
            } else {
                return None;
            }
        } else {
            // 1,23,456 -> group separators only when the final group is three digits.
            if cleaned.rsplit(',').next().map(str::len) == Some(3) {
                cleaned = cleaned.replace(',', "");
            } else {
                return None;
            }
        }
    } else if dots > 1 {
        // 1.234.567 has no decimal part; anything else is ambiguous.
        if cleaned.rsplit('.').next().map(str::len) == Some(3) {
            cleaned = cleaned.replace('.', "");
        } else {
            return None;
        }
    }

    if cleaned.matches('.').count() == 0
        && cleaned.len() > 1
        && cleaned.starts_with('0')
        && cleaned != "0"
    {
        // Preserve leading-zero identifiers only when they are not amounts.
        return None;
    }
    if cleaned.chars().filter(|c| c.is_ascii_digit()).count() > 15 {
        return None;
    }
    let value = Decimal::from_str_exact(&cleaned).ok()?;
    // Amounts are stored as NUMERIC(18,4).
    if value >= Decimal::from(100_000_000_000_000_i64) {
        return None;
    }
    Some(if negative { -value } else { value })
}

/// Whether the spaces in a number separate thousands, as in "12 345,00". Two
/// numbers side by side ("2 45.00") are not one amount.
fn spaces_group_thousands(s: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^[-+]?\s*[0-9]{1,3}(?:\s[0-9]{3})+(?:[.,][0-9]{1,4})?$").expect("group regex")
    })
    .is_match(s)
}

/// Dates typed by a person or read from a document that are older than this are
/// mistakes for the kinds of documents DocuNexa reads.
const FIRST_TYPED_YEAR: i32 = 1990;

/// Reads a text that is one date and nothing else.
pub fn parse_date(input: &str) -> Option<NaiveDate> {
    let s = input.trim().trim_end_matches([',', '.', ';']);
    dates_in(s)
        .find(|(range, _)| range.start == 0 && range.end == s.len())
        .and_then(|(_, date)| date)
}

/// The date a text starts with; a time or other words may follow it.
fn leading_date(input: &str) -> Option<NaiveDate> {
    let s = input.trim_start_matches(|c: char| !c.is_alphanumeric());
    dates_in(s)
        .next()
        .filter(|(range, _)| range.start == 0)
        .and_then(|(_, date)| date)
}

/// Everything in the text that is written like a date, with its value when that
/// is certain. 03/04/2026 is a date, but nobody can tell which one.
fn dates_in(s: &str) -> impl Iterator<Item = (std::ops::Range<usize>, Option<NaiveDate>)> + '_ {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        const WEEKDAY: &str = r"(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*[.,]?\s+)?";
        const MONTH: &str = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}";
        Regex::new(&format!(
            r"(?ix)\b{WEEKDAY}(?:
                (\d{{4}})([-/.])(\d{{1,2}})([-/.])(\d{{1,2}})
              | (\d{{1,2}})\s?([-/.])\s?(\d{{1,2}})\s?([-/.])\s?(\d{{4}}|\d{{2}})
              | (\d{{1,2}})(?:st|nd|rd|th)?[\s\-/.,]*{MONTH}[\s\-/.,']*(\d{{4}}|\d{{2}})
              | {MONTH}[\s\-/.]*(\d{{1,2}})(?:st|nd|rd|th)?[\s\-/.,']+(\d{{4}}|\d{{2}})
              | ((?:19|20)\d{{2}})(\d{{2}})(\d{{2}})
            )(?:\b|T)"
        ))
        .expect("date regex")
    });
    re.captures_iter(s).map(|caps| {
        let text = |i: usize| caps.get(i).map_or("", |m| m.as_str());
        let number = |i: usize| text(i).parse::<u32>().unwrap_or(0);
        let date = if caps.get(1).is_some() {
            (text(2) == text(4)).then(|| (number(1), number(3), number(5)))
        } else if caps.get(6).is_some() {
            let (a, b) = (number(6), number(8));
            // Dotted dates put the day first everywhere. With other separators
            // the order is only certain when one number cannot be a month.
            if text(7) != text(9) {
                None
            } else if text(7) == "." || a > 12 || a == b {
                Some((year(text(10)), b, a))
            } else if b > 12 {
                Some((year(text(10)), a, b))
            } else {
                None
            }
        } else if caps.get(11).is_some() {
            Some((year(text(13)), month(text(12)), number(11)))
        } else if caps.get(14).is_some() {
            Some((year(text(16)), month(text(14)), number(15)))
        } else {
            Some((number(17), number(18), number(19)))
        };
        let date = date
            .filter(|(y, _, _)| (1900..=2200).contains(y))
            .and_then(|(y, m, d)| NaiveDate::from_ymd_opt(y as i32, m, d));
        (caps.get(0).expect("whole match").range(), date)
    })
}

/// 26 means 2026, and 97 means 1997.
fn year(text: &str) -> u32 {
    let value = text.parse().unwrap_or(0);
    match text.len() {
        2 if value >= 90 => 1900 + value,
        2 => 2000 + value,
        _ => value,
    }
}

fn month(name: &str) -> u32 {
    const NAMES: [&str; 12] = [
        "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
    ];
    let name = name.to_lowercase();
    NAMES
        .iter()
        .position(|m| *m == name)
        .map_or(0, |i| i as u32 + 1)
}

/// The first date in the text that no label explains. Lines about another date
/// (when to pay, until when goods can be returned) are left out.
fn unlabelled_date(lines: &[&str]) -> Option<NaiveDate> {
    static OTHER: OnceLock<Regex> = OnceLock::new();
    let other = OTHER.get_or_init(|| {
        Regex::new(r"(?i)\b(?:due|pay by|valid|expir\w*|until|before|best by|deliver\w*|from|period|since|born|birth|dob|established|printed|exchange|return\w*)\b")
            .expect("other date regex")
    });
    lines
        .iter()
        .filter(|line| !other.is_match(line))
        .find_map(|line| dates_in(line).find_map(|(_, date)| date))
}

/// Deterministic rule-based extraction used when no AI provider is configured,
/// and as the resilient fallback when a provider fails. It only emits values
/// that match explicit labels. It never fills a field from a guess, and every
/// confidence score is labelled `heuristic` (not a probability).
pub fn deterministic_extract(text: &str) -> (Extraction, Vec<FieldValue>) {
    let mut extraction = Extraction {
        document_type: classify(text),
        ..Default::default()
    };
    let mut fields = Vec::new();
    let lines: Vec<&str> = text.lines().collect();

    let mut push =
        |key: &str, original: Option<String>, confidence: Option<f64>, evidence: Option<String>| {
            if let Some(v) = original.as_ref().filter(|v| !v.trim().is_empty()) {
                fields.push(FieldValue {
                    field_key: key.to_string(),
                    original_value: Some(v.clone()),
                    current_value: Some(v.clone()),
                    confidence,
                    confidence_basis: if confidence.is_some() {
                        ConfidenceBasis::Heuristic
                    } else {
                        ConfidenceBasis::Unavailable
                    },
                    source_page: None,
                    evidence,
                });
            }
        };

    let vendor = find_vendor(&lines);
    if let Some((name, evidence)) = vendor {
        extraction.vendor.name = Some(name.clone());
        push("vendor_name", Some(name), Some(0.55), Some(evidence));
    }

    if let Some((name, _)) = find_labeled_value(
        &lines,
        &["bill to", "billed to", "sold to", "buyer", "customer"],
    ) {
        extraction.buyer.name = Some(name.clone());
        push("buyer_name", Some(name), Some(0.55), None);
    }

    // On anything but an order, an order number refers to another document.
    let is_order = extraction.document_type == DocumentType::PurchaseOrder;
    let doc_number = find_labeled_values(
        &lines,
        &[
            "tax invoice number",
            "tax invoice no.",
            "tax invoice no",
            "invoice number",
            "invoice #",
            "invoice no.",
            "invoice no",
            "receipt number",
            "receipt #",
            "receipt no.",
            "receipt no",
            "credit note number",
            "credit note #",
            "credit note no.",
            "credit note no",
            "document number",
            "document #",
            "document no.",
            "document no",
            "doc no.",
            "doc no",
            "bill number",
            "bill #",
            "bill no.",
            "bill no",
            "cash bill no",
            "purchase order number",
            "purchase order #",
            "po number",
            "po #",
            "invoice",
            "no.",
        ]
        .into_iter()
        .filter(|label| is_order || !label.starts_with('p'))
        .collect::<Vec<_>>(),
    )
    .find_map(|value| document_number(&value))
    .or_else(|| {
        // Fallback: an identifier that starts with common document prefixes.
        // The digit keeps out words such as INVOICE and POWER.
        let re = Regex::new(r"\b(?:INV|PO|RCT|CN)[-/]?[A-Z0-9][A-Z0-9-/]{2,30}\b").ok()?;
        re.find_iter(text)
            .map(|m| m.as_str())
            .find(|m| {
                m.contains(|c: char| c.is_ascii_digit()) && (is_order || !m.starts_with("PO"))
            })
            .map(str::to_string)
    });
    if let Some(number) = doc_number {
        extraction.document_number = Some(number.clone());
        push("document_number", Some(number), Some(0.8), None);
    }

    if let Some(date) = find_labeled_date(
        &lines,
        &[
            "invoice date",
            "bill date",
            "receipt date",
            "credit note date",
            "order date",
            "document date",
            "date of issue",
            "issue date",
            "issued on",
            "issued",
            "dated",
            "date",
        ],
    ) {
        extraction.document_date = Some(date);
        push("document_date", Some(date.to_string()), Some(0.8), None);
    } else if let Some(date) = unlabelled_date(&lines) {
        extraction.document_date = Some(date);
        push("document_date", Some(date.to_string()), Some(0.5), None);
    }
    if let Some(date) = find_labeled_date(
        &lines,
        &[
            "due date",
            "payment due",
            "due on",
            "due by",
            "pay by",
            "due",
        ],
    ) {
        extraction.due_date = Some(date);
        push("due_date", Some(date.to_string()), Some(0.8), None);
    }

    if let Some(currency) = find_currency(text) {
        extraction.currency = Some(currency.clone());
        push("currency", Some(currency), Some(0.9), None);
    }

    let subtotal = find_labeled_amount(
        &lines,
        &[
            "subtotal",
            "sub-total",
            "sub total",
            "net amount",
            "taxable amount",
            "taxable value",
            "total before tax",
        ],
    );
    if let Some(v) = subtotal {
        extraction.subtotal = Some(v);
        push("subtotal", Some(money_text(v)), Some(0.85), None);
    }
    let tax = find_tax(&lines);
    if let Some(v) = tax {
        extraction.tax_amount = Some(v);
        push("tax_amount", Some(money_text(v)), Some(0.85), None);
    }
    let total = find_labeled_amount(
        &lines,
        &[
            "grand total",
            "amount due",
            "total due",
            "amount payable",
            "total payable",
            "net payable",
            "net total",
            "nett total",
            "invoice total",
            "bill total",
            "bill amount",
            "total amount",
            "total sales",
            "rounded total",
            "balance due",
            "total",
        ],
    );
    if let Some(v) = total {
        extraction.total_amount = Some(v);
        push("total_amount", Some(money_text(v)), Some(0.9), None);
    }

    if let Some((po, _)) = find_labeled_value(
        &lines,
        &[
            "purchase order number",
            "purchase order no.",
            "purchase order no",
            "purchase order #",
            "purchase order",
            "po number",
            "po #",
            "p.o. number",
        ],
    ) {
        extraction.purchase_order_number = Some(po.clone());
        push("purchase_order_number", Some(po), Some(0.8), None);
    }
    if let Some((terms, _)) = find_labeled_value(&lines, &["payment terms", "terms"])
        && terms.len() <= 120
    {
        extraction.payment_terms = Some(terms.clone());
        push("payment_terms", Some(terms), Some(0.6), None);
    }

    for line in &lines {
        if let Some(caps) = line_item_re().captures(line) {
            let description = caps[1].trim().to_string();
            let quantity = parse_amount(&caps[2]);
            let unit_price = parse_amount(&caps[3]);
            let line_total = parse_amount(&caps[4]);
            if description.is_empty() || description.len() > 200 {
                continue;
            }
            extraction.line_items.push(LineItem {
                description,
                quantity,
                unit_price,
                tax_rate: None,
                line_total,
            });
        }
    }
    if !extraction.line_items.is_empty() {
        let json = serde_json::to_string(&extraction.line_items).unwrap_or_else(|_| "[]".into());
        push("line_items", Some(json), Some(0.7), None);
    }

    if !matches!(extraction.document_type, DocumentType::Unknown) {
        push(
            "document_type",
            Some(extraction.document_type.as_str().to_string()),
            Some(0.7),
            None,
        );
    }

    normalize_extraction(&mut extraction);
    (extraction, fields)
}

fn find_vendor(lines: &[&str]) -> Option<(String, String)> {
    const EXCLUDE: [&str; 20] = [
        "invoice",
        "receipt",
        "purchase order",
        "credit note",
        "tax invoice",
        "cash bill",
        "cash receipt",
        "date",
        "time",
        "total",
        "bill to",
        "billed to",
        "ship to",
        "page",
        "original",
        "copy",
        "tel",
        "gst",
        "welcome",
        "cashier",
    ];
    static COMPANY: OnceLock<Regex> = OnceLock::new();
    let company = COMPANY.get_or_init(|| {
        Regex::new(r"(?i)\b(?:sdn|bhd|berhad|ltd|limited|llp|llc|inc|corp|corporation|company|gmbh|pvt|plc|pte|pty|enterprises?|trading|traders|industries|restaurants?|restoran|cafe|café|bakery|kitchens?|hotel|supermarket|hypermarket|mart|minimarket|stores?|shop|pharmacy|hardware|stationer(?:y|s)|services|solutions|supply|supplies|holdings)\b")
            .expect("company regex")
    });
    if let Some((name, _)) = find_labeled_value(lines, &["vendor", "supplier", "seller", "sold by"])
    {
        let evidence = format!("Labelled as the vendor: {name}");
        return Some((name, evidence));
    }
    let headings: Vec<&str> = lines
        .iter()
        .take(15)
        .filter_map(|line| {
            // A second column on the same line is usually the title.
            let trimmed = cells(line).next()?.trim_matches(['-', '*', '=', ' ']);
            let lower = trimmed.to_lowercase();
            let usable = (2..=80).contains(&trimmed.len())
                && trimmed.chars().filter(|c| c.is_alphabetic()).count() >= 2
                && !EXCLUDE.iter().any(|kw| lower.starts_with(kw))
                && !lower.contains('@')
                && !lower.contains("http");
            usable.then_some(trimmed)
        })
        .collect();
    let first = *headings.first()?;
    // Scans often carry a person's name or a stamp above the letterhead, so a
    // heading that says it is a business goes first.
    let name = headings
        .iter()
        .take(6)
        .find(|h| !h.contains(':') && company.is_match(h))
        .copied()
        .unwrap_or(first);
    Some((
        name.to_string(),
        if name == first {
            format!("First heading line: {name}")
        } else {
            format!("Heading line: {name}")
        },
    ))
}

/// The columns of a line. Text taken from a page keeps them apart with a wide gap.
fn cells(line: &str) -> impl Iterator<Item = &str> {
    static GAP: OnceLock<Regex> = OnceLock::new();
    GAP.get_or_init(|| Regex::new(r"\t+|\s{3,}").expect("gap regex"))
        .split(line)
        .map(str::trim)
        .filter(|cell| !cell.is_empty())
}

/// Every place in the lines where a label can stand: the start of a line and
/// the start of each column in it.
fn label_places<'a>(lines: &[&'a str]) -> Vec<&'a str> {
    lines
        .iter()
        .flat_map(|line| {
            cells(line).map(move |cell| {
                let start = cell.as_ptr() as usize - line.as_ptr() as usize;
                line[start..].trim_end()
            })
        })
        .collect()
}

fn find_labeled_value(lines: &[&str], labels: &[&str]) -> Option<(String, usize)> {
    let value = find_labeled_values(lines, labels).next()?;
    let line = lines.iter().position(|line| line.contains(&value))?;
    Some((value, line))
}

/// The values beside the labels, best label first.
fn find_labeled_values(lines: &[&str], labels: &[&str]) -> impl Iterator<Item = String> {
    let places = label_places(lines);
    labels
        .iter()
        .filter_map(|label| {
            let re = Regex::new(&format!(
                r"(?i)^\s*{}(\s*[:#]\s*|\s*)(\S.*?)\s*$",
                regex::escape(label)
            ))
            .ok()?;
            Some((*label, re))
        })
        .flat_map(|(label, re)| {
            places
                .iter()
                .filter_map(|place| {
                    let caps = re.captures(place)?;
                    let (gap, value) = (&caps[1], cells(caps.get(2)?.as_str()).next()?);
                    let separated = gap.contains([':', '#']);
                    let found = separated && !value.starts_with([':', '#'])
                        || !separated && follows_label(label, gap, value);
                    found.then(|| value.to_string())
                })
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>()
        .into_iter()
}

/// The identifier in the text after a number label. One line often carries the
/// next label too ("Invoice No: 123 Date: ..."), and a value without a digit is
/// a word that OCR put there.
fn document_number(value: &str) -> Option<String> {
    static NEXT: OnceLock<Regex> = OnceLock::new();
    let next = NEXT.get_or_init(|| {
        Regex::new(
            r"(?i)\s+(?:date|dated|time|page|due|cashier|counter|table|tel|gst|terms|po)\b.*$",
        )
        .expect("next label regex")
    });
    let value = next.replace(value, "");
    let value = value.trim().trim_matches(|c: char| {
        matches!(c, ':' | '#' | '.' | ',' | '-' | '|') || c.is_whitespace()
    });
    let usable = value.len() <= 64
        && value.contains(|c: char| c.is_ascii_digit())
        && dates_in(value)
            .next()
            .is_none_or(|(r, _)| r.len() < value.len());
    usable.then(|| value.to_string())
}

/// Whether text after a label without a colon is its value. "Invoice INV-9" and
/// "Bill to Fabrikam" are; "Invoice date: 1 May" is another label, and "Terms
/// and conditions apply" is prose.
fn follows_label(label: &str, gap: &str, value: &str) -> bool {
    if value.contains(':') || (gap.is_empty() && !label.ends_with(['#', '.'])) {
        return false;
    }
    let first = value.split_whitespace().next().unwrap_or_default();
    first.chars().any(|c| c.is_ascii_digit())
        || first.eq_ignore_ascii_case("net")
        || ["number", "no", "no.", "#", " to", "payment terms"]
            .iter()
            .any(|end| label.ends_with(end))
}

fn find_labeled_amount(lines: &[&str], labels: &[&str]) -> Option<Decimal> {
    let places = label_places(lines);
    let mut zero = None;
    for label in labels {
        // A note or a rate can stand between the label and its amount:
        // "Total (incl. tax)", "VAT 20%:", "CGST @ 9%".
        let re = Regex::new(&format!(
            r"(?i)^\s*{}\b(?:\s*\([^)]*\))?(?:\s*(?:incl\w*|excl\w*)\.?(?:\s+(?:of\s+)?(?:gst|vat|tax))?)?\s*[:#=]?(?:\s*[@(]?\s*[0-9]+(?:[.,][0-9]+)?\s*%\s*\)?)?\s*[:#=]?\s*(.+?)\s*$",
            regex::escape(label)
        ))
        .ok()?;
        let (mut found, mut loose) = (None, None);
        for place in &places {
            let Some(caps) = re.captures(place) else {
                continue;
            };
            let rest = caps.get(1).map_or("", |m| m.as_str());
            // Tax tables put several amounts in a row; the label's own is last.
            let amount = parse_amount(rest).or_else(|| cells(rest).map_while(parse_amount).last());
            // Keep the last matching occurrence (totals are often repeated).
            // A zero is change or rounding when another amount is there.
            match amount {
                Some(value) if value.is_zero() => zero = Some(value),
                Some(value) => found = Some(value),
                None => loose = last_amount(rest).or(loose),
            }
        }
        if let Some(value) = found.or(loose) {
            return Some(value);
        }
    }
    zero
}

/// The amount at the end of a row that OCR ran together, such as "3 RM 45.00".
/// Only for a row of numbers; a sentence is not an amount.
fn last_amount(rest: &str) -> Option<Decimal> {
    let numbers = rest
        .split_whitespace()
        .all(|word| parse_amount(word).is_some() || currency_code(word).is_some() || word == "$");
    let last = rest.split_whitespace().last()?;
    (numbers && last.contains('.'))
        .then(|| parse_amount(last))
        .flatten()
}

/// The tax on the document. Indian invoices split it, so CGST, SGST and IGST
/// are added together unless the document states their sum.
fn find_tax(lines: &[&str]) -> Option<Decimal> {
    // A registration number after "GST" or "VAT" is not an amount of money.
    let amount = |labels: &[&str]| {
        find_labeled_amount(lines, labels).filter(|v| v.abs() < Decimal::from(100_000_000))
    };
    if let Some(total) = amount(&["total tax", "total gst", "total vat", "tax amount"]) {
        return Some(total);
    }
    let parts: Vec<Decimal> = ["cgst", "sgst", "utgst", "igst"]
        .iter()
        .filter_map(|label| amount(&[label]))
        .collect();
    if !parts.is_empty() {
        return Some(parts.into_iter().sum());
    }
    amount(&["sales tax", "gst amount", "vat amount", "vat", "gst", "tax"])
}

fn find_labeled_date(lines: &[&str], labels: &[&str]) -> Option<NaiveDate> {
    let places = label_places(lines);
    for label in labels {
        let re = Regex::new(&format!(
            r"(?i)^\s*{}\b\s*[:#]?\s*(.+?)\s*$",
            regex::escape(label)
        ))
        .ok()?;
        for place in &places {
            if let Some(caps) = re.captures(place)
                && let Some(date) = leading_date(&caps[1])
            {
                return Some(date);
            }
        }
    }
    None
}

/// Reads provider output into the canonical schema field by field. Models omit
/// keys, send numbers instead of strings and write dates loosely; one malformed
/// value must become "not extracted", not fail the whole document.
pub fn extraction_from_json(value: &Value) -> Extraction {
    let text = |v: &Value| match v {
        Value::String(s) => Some(s.trim().to_string()).filter(|s| !s.is_empty()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    };
    let amount = |v: &Value| text(v).and_then(|s| parse_amount(&s));
    let date = |v: &Value| text(v).and_then(|s| leading_date(&s));
    let party = |v: &Value| Party {
        name: text(&v["name"]),
        address: text(&v["address"]),
        tax_id: text(&v["tax_id"]),
    };
    Extraction {
        document_type: text(&value["document_type"])
            .and_then(|t| DocumentType::parse(&t).ok())
            .unwrap_or(DocumentType::Unknown),
        vendor: party(&value["vendor"]),
        buyer: party(&value["buyer"]),
        document_number: text(&value["document_number"]),
        document_date: date(&value["document_date"]),
        due_date: date(&value["due_date"]),
        currency: text(&value["currency"]),
        subtotal: amount(&value["subtotal"]),
        tax_amount: amount(&value["tax_amount"]),
        total_amount: amount(&value["total_amount"]),
        purchase_order_number: text(&value["purchase_order_number"]),
        payment_terms: text(&value["payment_terms"]),
        line_items: value["line_items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| {
                Some(LineItem {
                    description: text(&item["description"])?,
                    quantity: amount(&item["quantity"]),
                    unit_price: amount(&item["unit_price"]),
                    // Stored as NUMERIC(9,4); a larger "rate" is a misread number.
                    tax_rate: amount(&item["tax_rate"])
                        .filter(|r| r.abs() < Decimal::from(100_000)),
                    line_total: amount(&item["line_total"]),
                })
            })
            .collect(),
        notes: text(&value["notes"]),
    }
}

/// Normalizes presentation without changing the underlying numeric value.
pub fn normalize_extraction(extraction: &mut Extraction) -> Vec<String> {
    let mut warnings = Vec::new();
    if let Some(currency) = extraction.currency.take() {
        let trimmed = currency.trim();
        if let Some(code) = currency_code(trimmed) {
            extraction.currency = Some(code.to_string());
        } else {
            warnings.push(format!("Currency '{trimmed}' is not a known currency code"));
            extraction.currency = Some(trimmed.to_string());
        }
    }
    extraction.vendor.name = clean(extraction.vendor.name.take());
    extraction.vendor.address = clean(extraction.vendor.address.take());
    extraction.vendor.tax_id = clean(extraction.vendor.tax_id.take());
    extraction.buyer.name = clean(extraction.buyer.name.take());
    extraction.buyer.address = clean(extraction.buyer.address.take());
    extraction.buyer.tax_id = clean(extraction.buyer.tax_id.take());
    extraction.document_number = clean(extraction.document_number.take());
    extraction.purchase_order_number = clean(extraction.purchase_order_number.take());
    extraction.payment_terms = clean(extraction.payment_terms.take());
    extraction.notes = clean(extraction.notes.take());
    for item in &mut extraction.line_items {
        item.description = item.description.trim().to_string();
    }
    if let Some(n) = &extraction.document_number
        && n.len() > 64
    {
        warnings.push("Document number is unusually long".into());
    }
    warnings
}

fn clean(value: Option<String>) -> Option<String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Document fields for fields absent from the extraction. Keeping an explicit
/// row for every canonical field makes review and provenance consistent.
pub fn canonical_field_keys() -> [&'static str; 12] {
    [
        "document_type",
        "vendor_name",
        "buyer_name",
        "document_number",
        "document_date",
        "due_date",
        "currency",
        "subtotal",
        "tax_amount",
        "total_amount",
        "purchase_order_number",
        "payment_terms",
    ]
}

pub fn fields_from_extraction(extraction: &Extraction, fields: &mut Vec<FieldValue>) {
    for key in canonical_field_keys() {
        if fields.iter().any(|f| f.field_key == key) {
            continue;
        }
        let value = field_to_string(extraction, key);
        fields.push(FieldValue {
            field_key: key.to_string(),
            original_value: value.clone(),
            current_value: value,
            confidence: None,
            confidence_basis: ConfidenceBasis::Unavailable,
            source_page: None,
            evidence: None,
        });
    }
}

pub fn field_to_string(extraction: &Extraction, key: &str) -> Option<String> {
    match key {
        "document_type" => Some(extraction.document_type.as_str().to_string()),
        "vendor_name" => extraction.vendor.name.clone(),
        "buyer_name" => extraction.buyer.name.clone(),
        "document_number" => extraction.document_number.clone(),
        "document_date" => extraction.document_date.map(|d| d.to_string()),
        "due_date" => extraction.due_date.map(|d| d.to_string()),
        "currency" => extraction.currency.clone(),
        "subtotal" => extraction.subtotal.map(money_text),
        "tax_amount" => extraction.tax_amount.map(money_text),
        "total_amount" => extraction.total_amount.map(money_text),
        "purchase_order_number" => extraction.purchase_order_number.clone(),
        "payment_terms" => extraction.payment_terms.clone(),
        "line_items" => serde_json::to_string(&extraction.line_items).ok(),
        _ => None,
    }
}

/// A date a person typed. Refused with a reason instead of being guessed.
fn typed_date(input: &str) -> Result<NaiveDate, String> {
    let date = parse_date(input).ok_or(
        "Invalid date. Write it as 2026-12-15 or 15 Dec 2026; in 03/04/2026 the day and month cannot be told apart",
    )?;
    if date.year() < FIRST_TYPED_YEAR {
        return Err(format!("Check the year: {} is too long ago", date.year()));
    }
    Ok(date)
}

/// Applies a human correction to the canonical extraction while preserving the
/// original provider value in `document_fields`. Returns a validation error for
/// malformed numbers/dates rather than silently discarding the correction.
pub fn apply_correction(
    extraction: &mut Extraction,
    key: &str,
    raw: Option<&str>,
) -> Result<(), String> {
    let value = raw.map(str::trim).filter(|v| !v.is_empty());
    match key {
        "vendor_name" => extraction.vendor.name = value.map(str::to_string),
        "buyer_name" => extraction.buyer.name = value.map(str::to_string),
        "document_number" => extraction.document_number = value.map(str::to_string),
        "purchase_order_number" => extraction.purchase_order_number = value.map(str::to_string),
        "payment_terms" => extraction.payment_terms = value.map(str::to_string),
        "currency" => {
            extraction.currency = match value {
                Some(v) => Some(
                    currency_code(v)
                        .ok_or("Currency must be a known three-letter code, such as INR or USD")?
                        .to_string(),
                ),
                None => None,
            }
        }
        "document_date" => {
            extraction.document_date = match value {
                Some(v) => Some(typed_date(v)?),
                None => None,
            }
        }
        "due_date" => {
            extraction.due_date = match value {
                Some(v) => Some(typed_date(v)?),
                None => None,
            }
        }
        "subtotal" => {
            extraction.subtotal = match value {
                Some(v) => Some(parse_amount(v).ok_or_else(|| "Invalid amount".to_string())?),
                None => None,
            }
        }
        "tax_amount" => {
            extraction.tax_amount = match value {
                Some(v) => Some(parse_amount(v).ok_or_else(|| "Invalid amount".to_string())?),
                None => None,
            }
        }
        "total_amount" => {
            extraction.total_amount = match value {
                Some(v) => Some(parse_amount(v).ok_or_else(|| "Invalid amount".to_string())?),
                None => None,
            }
        }
        "document_type" => {
            extraction.document_type = match value {
                Some(v) => {
                    DocumentType::parse(v).map_err(|_| "Unknown document type".to_string())?
                }
                None => DocumentType::Unknown,
            }
        }
        other => return Err(format!("Field '{other}' cannot be edited directly")),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn amount_parsing_formats() {
        assert_eq!(parse_amount("$1,234.56").unwrap().to_string(), "1234.56");
        assert_eq!(parse_amount("1.234,56 €").unwrap().to_string(), "1234.56");
        assert_eq!(parse_amount("(45.00)").unwrap().to_string(), "-45.00");
        assert_eq!(parse_amount("12.5").unwrap().to_string(), "12.5");
        assert_eq!(parse_amount("-7.25").unwrap().to_string(), "-7.25");
        assert!(parse_amount("INV-100").is_none());
        assert!(parse_amount("").is_none());
        assert!(parse_amount("1.2.3.4").is_none());
    }

    #[test]
    fn date_parsing_rejects_ambiguity() {
        assert_eq!(
            parse_date("2026-09-01").unwrap(),
            NaiveDate::from_ymd_opt(2026, 9, 1).unwrap()
        );
        assert_eq!(
            parse_date("01 Sep 2026").unwrap(),
            NaiveDate::from_ymd_opt(2026, 9, 1).unwrap()
        );
        assert_eq!(
            parse_date("25/09/2026").unwrap(),
            NaiveDate::from_ymd_opt(2026, 9, 25).unwrap()
        );
        assert!(parse_date("09/01/2026").is_none());
    }

    #[test]
    fn provider_json_is_read_leniently() {
        let extraction = extraction_from_json(&serde_json::json!({
            "document_type": "receipt",
            "vendor": null,
            "document_date": "sometime last week",
            "total_amount": 108.5,
            "tax_amount": "8.50",
            "line_items": [{"description": "Tea", "quantity": 2}, {"description": null}]
        }));
        assert_eq!(extraction.document_type, DocumentType::Receipt);
        assert_eq!(extraction.vendor.name, None);
        assert_eq!(extraction.document_date, None);
        assert_eq!(extraction.total_amount.unwrap().to_string(), "108.5");
        assert_eq!(extraction.subtotal, None);
        assert_eq!(extraction.line_items.len(), 1);
    }

    #[test]
    fn classification() {
        assert_eq!(classify("TAX INVOICE\nTotal"), DocumentType::SalesInvoice);
        assert_eq!(classify("PURCHASE ORDER 123"), DocumentType::PurchaseOrder);
        assert_eq!(classify("Credit Note CN-4"), DocumentType::CreditNote);
        assert_eq!(classify("Coffee receipt"), DocumentType::Receipt);
        assert_eq!(classify("Statement"), DocumentType::Unknown);
    }

    #[test]
    fn deterministic_extraction_does_not_invent_missing_fields() {
        let (extraction, fields) = deterministic_extract(
            "Northwind Supply\nInvoice #: INV-1001\nDate: 2026-09-01\nTotal: 108.00 USD",
        );
        assert_eq!(extraction.vendor.name.as_deref(), Some("Northwind Supply"));
        assert_eq!(extraction.document_number.as_deref(), Some("INV-1001"));
        assert_eq!(extraction.total_amount.unwrap().to_string(), "108.00");
        assert_eq!(extraction.currency.as_deref(), Some("USD"));
        assert!(extraction.due_date.is_none());
        assert!(!fields.iter().any(|f| f.field_key == "due_date"));
    }

    #[test]
    fn correction_validates_dates_and_amounts() {
        let mut extraction = Extraction::default();
        assert!(apply_correction(&mut extraction, "due_date", Some("not a date")).is_err());
        assert!(apply_correction(&mut extraction, "total_amount", Some("abc")).is_err());
        apply_correction(&mut extraction, "total_amount", Some("1,200.50")).unwrap();
        assert_eq!(extraction.total_amount.unwrap().to_string(), "1200.50");
    }

    #[test]
    fn all_canonical_fields_are_materialized() {
        let (extraction, mut fields) = deterministic_extract("Invoice #: A-1\nTotal: 5.00");
        fields_from_extraction(&extraction, &mut fields);
        for key in canonical_field_keys() {
            assert!(fields.iter().any(|f| f.field_key == key), "missing {key}");
        }
    }

    #[test]
    fn amounts_with_symbols_and_accents_never_panic() {
        for (input, expected) in [
            ("€100", "100"),
            ("₹1,234", "1234"),
            ("₹ 1,23,456.50", "123456.50"),
            ("12€", "12"),
            ("5 €", "5"),
            ("12,50 €", "12.50"),
            ("AED 40.00", "40.00"),
            ("40.00 CNY", "40.00"),
            ("0,125", "0.125"),
            ("45.00 CR", "-45.00"),
        ] {
            assert_eq!(
                parse_amount(input).map(|v| v.to_string()).as_deref(),
                Some(expected),
                "{input}"
            );
        }
        for input in [
            "é",
            "日本語",
            "€",
            "(",
            ")",
            "()",
            "(€)",
            "İ cr",
            "ß 12 é",
            "–5",
            "é€5",
            "999999999999999",
        ] {
            let _ = parse_amount(input);
        }
    }

    #[test]
    fn labels_do_not_swallow_neighbouring_text() {
        let (e, _) = deterministic_extract(
            "Northwind Supply\nInvoice date: 2026-09-01\nInvoice to: Fabrikam\nTotal: 10.00",
        );
        assert_eq!(e.document_number, None);
        let (e, _) =
            deterministic_extract("Contoso\nPurchase Order\nPurchase order number: PO-77\n");
        assert_eq!(e.purchase_order_number.as_deref(), Some("PO-77"));
        let (e, _) = deterministic_extract("Contoso\nInvoice INV-9\nCustomer service: 555\n");
        assert_eq!(e.document_number.as_deref(), Some("INV-9"));
        assert_eq!(e.buyer.name, None);
    }

    #[test]
    fn an_invoice_that_mentions_an_order_is_an_invoice() {
        assert_eq!(
            classify("Acme\nINVOICE\nPurchase order number: 7\nPay on receipt"),
            DocumentType::SupplierInvoice
        );
        assert_eq!(
            classify("Acme\nPURCHASE ORDER\nSend the invoice to accounts"),
            DocumentType::PurchaseOrder
        );
    }

    #[test]
    fn extra_decimals_are_kept_as_text() {
        let e = Extraction {
            total_amount: parse_amount("12.3456"),
            subtotal: parse_amount("5"),
            ..Default::default()
        };
        assert_eq!(
            field_to_string(&e, "total_amount").as_deref(),
            Some("12.3456")
        );
        assert_eq!(field_to_string(&e, "subtotal").as_deref(), Some("5.00"));
    }

    fn day(y: i32, m: u32, d: u32) -> Option<NaiveDate> {
        NaiveDate::from_ymd_opt(y, m, d)
    }

    #[test]
    fn negative_and_local_amounts_are_read() {
        for (input, expected) in [
            ("-€50.00", "-50.00"),
            ("-₹500.00", "-500.00"),
            ("€-50.00", "-50.00"),
            ("(€50.00)", "-50.00"),
            ("−50.00", "-50.00"),
            ("12\u{a0}345,00", "12345.00"),
            ("Rs. 1,180.00", "1180.00"),
            ("Rs 1,180", "1180"),
            ("Rs.1,180.00", "1180.00"),
            ("INR1,180.00", "1180.00"),
            ("INR ₹1,180.00", "1180.00"),
            ("AED 1,180.00", "1180.00"),
            ("1,500/-", "1500"),
            ("Rs. 1,500/-", "1500"),
            ("RM327.00", "327.00"),
            ("S$ 12.50", "12.50"),
            ("$45.00 USD", "45.00"),
        ] {
            assert_eq!(
                parse_amount(input).map(|v| v.to_string()).as_deref(),
                Some(expected),
                "{input}"
            );
        }
        assert_eq!(parse_amount("2 45.00"), None, "two numbers");
        assert_eq!(parse_amount("5 rooms"), None);
    }

    #[test]
    fn dates_in_common_formats_are_read() {
        for input in [
            "15-12-2026",
            "15.12.2026",
            "15/12/2026",
            "15-Dec-26",
            "15 Dec 2026",
            "15th December, 2026",
            "Dec 15, 2026",
            "Tuesday, 15 December 2026",
            "15/12/26",
            "15.12.26",
            "2026-12-15",
            "2026/12/15",
            "20261215",
        ] {
            assert_eq!(parse_date(input), day(2026, 12, 15), "{input}");
        }
        assert_eq!(parse_date("03.04.2026"), day(2026, 4, 3), "dots: day first");
        for input in [
            "03/04/2026",
            "03-04-26",
            "0026-12-15",
            "31/02/2026",
            "15-12/2026",
            "15/12/2026 8pm",
            "1234",
            "é15/12/2026",
        ] {
            assert_eq!(parse_date(input), None, "{input}");
        }
        assert_eq!(leading_date("15/12/2026 8:13 PM"), day(2026, 12, 15));
        assert_eq!(leading_date("2026-12-15T10:00:00Z"), day(2026, 12, 15));
    }

    #[test]
    fn typed_values_are_checked() {
        let mut e = Extraction::default();
        apply_correction(&mut e, "total_amount", Some("-€50.00")).unwrap();
        assert_eq!(e.total_amount.unwrap().to_string(), "-50.00");
        apply_correction(&mut e, "document_date", Some("15/12/26")).unwrap();
        assert_eq!(e.document_date, day(2026, 12, 15));
        assert!(apply_correction(&mut e, "document_date", Some("15/12/1987")).is_err());
        assert!(apply_correction(&mut e, "document_date", Some("0026-12-15")).is_err());
        assert!(apply_correction(&mut e, "currency", Some("XXZ")).is_err());
        apply_correction(&mut e, "currency", Some("Rs.")).unwrap();
        assert_eq!(e.currency.as_deref(), Some("INR"));
    }

    #[test]
    fn an_indian_gst_invoice_is_read() {
        let (e, _) = deterministic_extract(
            "Sharma Traders\nTAX INVOICE\nInvoice No: GST/2026/118\nInvoice Date: 15-12-2026\nDue Date: 30-12-2026\nTaxable Value: Rs. 1,000.00\nCGST @ 9%: ₹90.00\nSGST @ 9%: ₹90.00\nGrand Total: Rs. 1,180.00",
        );
        assert_eq!(e.document_number.as_deref(), Some("GST/2026/118"));
        assert_eq!(e.document_date, day(2026, 12, 15));
        assert_eq!(e.due_date, day(2026, 12, 30));
        assert_eq!(e.currency.as_deref(), Some("INR"));
        assert_eq!(e.subtotal.unwrap().to_string(), "1000.00");
        assert_eq!(e.tax_amount.unwrap().to_string(), "180.00");
        assert_eq!(e.total_amount.unwrap().to_string(), "1180.00");
    }

    #[test]
    fn tax_lines_with_a_rate_are_read() {
        for (text, expected) in [
            ("CGST: ₹90.00\nSGST: ₹90.00", Some("180.00")),
            ("VAT 20%: GBP 20.00", Some("20.00")),
            ("GST 18.00%         INR 2,923.78", Some("2923.78")),
            ("GST (6%) 1.50", Some("1.50")),
            ("IGST 18% 180.00\nTotal tax: 180.00", Some("180.00")),
            ("GST 18%", None),
            ("GST Reg No: 000123456789", None),
            ("VAT 123456789", None),
        ] {
            let (e, _) = deterministic_extract(text);
            assert_eq!(
                e.tax_amount.map(|v| v.to_string()).as_deref(),
                expected,
                "{text}"
            );
        }
    }

    #[test]
    fn payment_terms_and_order_references_do_not_change_the_type() {
        for text in [
            "Acme\nPayment Terms: Due on receipt\nINVOICE\nInvoice Number: INV-1",
            "Acme\nPurchase Order: PO-7781\nINVOICE\nInvoice Number: INV-1",
        ] {
            let (e, _) = deterministic_extract(text);
            assert_eq!(e.document_type, DocumentType::SupplierInvoice, "{text}");
        }
    }

    #[test]
    fn a_document_number_needs_a_digit() {
        for text in [
            "Shop\nTAX INVOICE\nTotal 5.00",
            "Shop\nInvoice No: -\nTotal 5.00",
            "Shop\nPOWER BANK 5.00",
            "Shop\nInvoice: 15/12/2026",
        ] {
            let (e, _) = deterministic_extract(text);
            assert_eq!(e.document_number, None, "{text}");
        }
        let (e, _) = deterministic_extract("Shop\nINVOICE\nPurchase Order: PO-2026-372");
        assert_eq!(e.document_number, None, "the order's number");
        let (e, _) = deterministic_extract("Shop\nINVOICE\nInvoice No : 7781 Date : 15/12/2026");
        assert_eq!(e.document_number.as_deref(), Some("7781"));
    }

    #[test]
    fn a_receipt_without_labels_is_read() {
        let (e, fields) = deterministic_extract(
            "TAN WOON YANN\nBOOK TA K (TAMAN DAYA) SDN BHD\n789417-W\nTAX INVOICE\n25/12/2018 8:13:39 PM\nTotal RM 327.00\nCash 330.00\nRounding 0.00\nBalance due 0.00",
        );
        assert_eq!(
            e.vendor.name.as_deref(),
            Some("BOOK TA K (TAMAN DAYA) SDN BHD")
        );
        assert_eq!(e.document_date, day(2018, 12, 25));
        assert_eq!(e.currency.as_deref(), Some("MYR"));
        assert_eq!(e.total_amount.unwrap().to_string(), "327.00");
        let date = fields
            .iter()
            .find(|f| f.field_key == "document_date")
            .unwrap();
        assert_eq!(date.confidence, Some(0.5), "unlabelled dates need a look");
    }

    #[test]
    fn columns_on_one_line_are_separate_values() {
        let (e, _) = deterministic_extract(
            "Vellum & Ink Bookbinders                       INVOICE\n\nNo.                  INV-2026-7218\nDate                 29 April 2026\nDue                  June 13, 2026\nBilled to            Meridian Dental Clinic\n                          Subtotal       INR 16,243.24\n                       GST 18.00%         INR 2,923.78\n                      Grand Total        INR 19,167.02",
        );
        assert_eq!(e.vendor.name.as_deref(), Some("Vellum & Ink Bookbinders"));
        assert_eq!(e.document_number.as_deref(), Some("INV-2026-7218"));
        assert_eq!(e.document_date, day(2026, 4, 29));
        assert_eq!(e.due_date, day(2026, 6, 13));
        assert_eq!(e.buyer.name.as_deref(), Some("Meridian Dental Clinic"));
        assert_eq!(e.subtotal.unwrap().to_string(), "16243.24");
        assert_eq!(e.tax_amount.unwrap().to_string(), "2923.78");
        assert_eq!(e.total_amount.unwrap().to_string(), "19167.02");
    }

    #[test]
    fn currencies_are_named_by_the_document_only() {
        for (text, expected) in [
            ("Total $45.00", None),
            ("BUY ALL 3\nTRY AGAIN\nTotal 45.00", None),
            ("Total TRY 45.00", Some("TRY")),
            ("Total CAD 45.00", Some("CAD")),
            ("Currency: CAD", Some("CAD")),
            ("Total (RM) 45.00", Some("MYR")),
            ("ROOM 12\nTotal 45.00", None),
            ("Total: 1,180.00 INR\nUSD accepted", Some("INR")),
        ] {
            assert_eq!(find_currency(text).as_deref(), expected, "{text}");
        }
    }
}
