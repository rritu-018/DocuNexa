use std::collections::{HashMap, HashSet};

use chrono::NaiveDate;
use docunexa_core::extraction::money_text;
use docunexa_core::models::{DuplicateFingerprint, DuplicateMatch};
use docunexa_core::output::{DocumentResult, Entry, OutputValue, Table, output_value};
use rust_decimal::Decimal;
use serde_json::json;
use sqlx::{FromRow, PgConnection, PgExecutor, PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::ApiError;
use crate::services::{
    AuditRow, DocumentListRow, DocumentRow, DuplicateCandidateRow, ExportFilters, ExtractionRunRow,
    FieldRow, LineItemRow, SettingsRow, ValidationRow,
};

#[derive(FromRow)]
struct FingerprintRow {
    id: Uuid,
    sha256: String,
    vendor_name: Option<String>,
    document_number: Option<String>,
    document_date: Option<NaiveDate>,
    currency: Option<String>,
    total_amount: Option<Decimal>,
}

/// Processed documents in the workspace that share a checksum, document number
/// or vendor with the incoming one. The matcher needs one of these, so anything
/// left out could not match. The limit only bites for a vendor with a very long
/// history, and the ordering then drops the weakest candidates.
pub async fn possible_duplicates(
    pool: impl PgExecutor<'_>,
    workspace_id: Uuid,
    incoming: &DuplicateFingerprint,
) -> Result<Vec<DuplicateFingerprint>, sqlx::Error> {
    let rows = sqlx::query_as::<_, FingerprintRow>(
        "SELECT id, sha256, vendor_name, document_number, document_date, currency, total_amount
         FROM documents
         WHERE workspace_id = $1 AND id <> $2
           AND processing_status IN ('completed', 'review_required')
           AND (sha256 = $3
                OR duplicate_lookup_key(document_number) = duplicate_lookup_key($4)
                OR duplicate_lookup_key(vendor_name) = duplicate_lookup_key($5))
         ORDER BY (sha256 = $3) DESC,
                  (duplicate_lookup_key(document_number) = duplicate_lookup_key($4)) IS TRUE DESC,
                  (total_amount = $6) IS TRUE DESC,
                  (document_date = $7) IS TRUE DESC,
                  created_at DESC, id DESC
         LIMIT 500",
    )
    .bind(workspace_id)
    .bind(incoming.document_id)
    .bind(&incoming.sha256)
    .bind(&incoming.document_number)
    .bind(&incoming.vendor_name)
    .bind(incoming.total_amount)
    .bind(incoming.document_date)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| DuplicateFingerprint {
            document_id: r.id,
            sha256: r.sha256,
            vendor_name: r.vendor_name,
            document_number: r.document_number,
            document_date: r.document_date,
            currency: r.currency,
            total_amount: r.total_amount,
        })
        .collect())
}

/// Replaces the pending candidates of a document, keeping every pair a person
/// has already decided on.
pub async fn save_duplicates(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    document_id: Uuid,
    matches: &[DuplicateMatch],
) -> Result<(), sqlx::Error> {
    let new_pairs: HashSet<(Uuid, Uuid)> = matches
        .iter()
        .map(|m| docunexa_core::duplicates::canonical_pair(document_id, m.candidate_document_id))
        .collect();
    let existing: Vec<(Uuid, Uuid)> = sqlx::query_as(
        "SELECT document_id, candidate_document_id FROM duplicate_candidates
             WHERE workspace_id = $1 AND status = 'pending'
               AND (document_id = $2 OR candidate_document_id = $2)",
    )
    .bind(workspace_id)
    .bind(document_id)
    .fetch_all(&mut *conn)
    .await?;
    for (left, right) in existing {
        if !new_pairs.contains(&(left, right)) {
            sqlx::query(
                "DELETE FROM duplicate_candidates
                     WHERE workspace_id = $1 AND document_id = $2 AND candidate_document_id = $3
                       AND status = 'pending'",
            )
            .bind(workspace_id)
            .bind(left)
            .bind(right)
            .execute(&mut *conn)
            .await?;
        }
    }
    for m in matches {
        let (left, right) =
            docunexa_core::duplicates::canonical_pair(document_id, m.candidate_document_id);
        sqlx::query(
            "INSERT INTO duplicate_candidates
                 (id, workspace_id, document_id, candidate_document_id, match_score, match_reasons)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (document_id, candidate_document_id) DO UPDATE SET
                    match_score = EXCLUDED.match_score,
                    match_reasons = EXCLUDED.match_reasons,
                    updated_at = now()
                 WHERE duplicate_candidates.status = 'pending'",
        )
        .bind(Uuid::new_v4())
        .bind(workspace_id)
        .bind(left)
        .bind(right)
        .bind(m.score)
        .bind(json!(m.reasons))
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Stores the text the extractor was given. Reprocessing replaces it.
pub async fn save_document_text(
    conn: &mut PgConnection,
    document_id: Uuid,
    ocr_engine: &str,
    page_count: u32,
    text: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO document_texts
         (document_id, ocr_engine, page_count, text_content, text_sha256)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (document_id) DO UPDATE SET
            ocr_engine = EXCLUDED.ocr_engine, page_count = EXCLUDED.page_count,
            text_content = EXCLUDED.text_content, text_sha256 = EXCLUDED.text_sha256,
            created_at = now()",
    )
    .bind(document_id)
    .bind(ocr_engine)
    .bind(page_count.max(1) as i32)
    .bind(text)
    .bind(crate::storage::sha256_hex(text.as_bytes()))
    .execute(conn)
    .await?;
    Ok(())
}

#[derive(Debug, Clone, Default)]
pub struct DocumentFilters {
    pub search: Option<String>,
    pub processing: Vec<String>,
    pub review: Vec<String>,
    pub document_types: Vec<String>,
    pub validation: Option<String>,
    pub from: Option<NaiveDate>,
    pub to: Option<NaiveDate>,
    pub ids: Vec<Uuid>,
    pub approved_only: bool,
    pub needs_review: bool,
    pub failed: bool,
    pub has_duplicates: bool,
    pub sort: String,
    pub direction: String,
    pub page: i64,
    pub page_size: i64,
}

fn split_csv(value: &Option<String>) -> Vec<String> {
    value
        .as_deref()
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

impl From<ExportFilters> for DocumentFilters {
    fn from(f: ExportFilters) -> Self {
        Self {
            search: f.search,
            processing: split_csv(&f.processing),
            review: split_csv(&f.review),
            document_types: split_csv(&f.document_type),
            validation: f.validation,
            from: f.from,
            to: f.to,
            ids: f.document_ids,
            approved_only: f.approved_only,
            page: 1,
            page_size: 100,
            ..Default::default()
        }
    }
}

impl DocumentFilters {
    pub fn normalized(mut self) -> Self {
        // The upper limit keeps the row offset far from overflowing.
        self.page = self.page.clamp(1, 1_000_000);
        self.page_size = self.page_size.clamp(1, 100);
        self
    }
}

fn escape_like(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn apply_filters(qb: &mut QueryBuilder<'_, Postgres>, f: &DocumentFilters) {
    if let Some(search) = f.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let pattern = format!(
            "%{}%",
            escape_like(&search.chars().take(120).collect::<String>())
        );
        qb.push(" AND (d.original_filename ILIKE ");
        qb.push_bind(pattern.clone());
        qb.push(" ESCAPE '\\' OR d.vendor_name ILIKE ");
        qb.push_bind(pattern.clone());
        qb.push(" ESCAPE '\\' OR d.document_number ILIKE ");
        qb.push_bind(pattern);
        qb.push(" ESCAPE '\\')");
    }
    if !f.processing.is_empty() {
        qb.push(" AND d.processing_status = ANY(");
        qb.push_bind(f.processing.clone());
        qb.push(")");
    }
    if !f.review.is_empty() {
        qb.push(" AND d.review_status = ANY(");
        qb.push_bind(f.review.clone());
        qb.push(")");
    }
    if !f.document_types.is_empty() {
        qb.push(" AND d.document_type = ANY(");
        qb.push_bind(f.document_types.clone());
        qb.push(")");
    }
    if let Some(validation) = &f.validation {
        qb.push(" AND d.validation_status = ");
        qb.push_bind(validation.clone());
    }
    if let Some(from) = f.from {
        qb.push(" AND COALESCE(d.document_date, (d.created_at AT TIME ZONE 'UTC')::date) >= ");
        qb.push_bind(from);
    }
    if let Some(to) = f.to {
        qb.push(" AND COALESCE(d.document_date, (d.created_at AT TIME ZONE 'UTC')::date) <= ");
        qb.push_bind(to);
    }
    if !f.ids.is_empty() {
        qb.push(" AND d.id = ANY(");
        qb.push_bind(f.ids.clone());
        qb.push(")");
    }
    if f.approved_only {
        qb.push(" AND d.review_status = 'approved'");
    }
    if f.needs_review {
        qb.push(" AND d.processing_status = 'review_required' AND d.review_status IN ('not_reviewed','in_review')");
    }
    if f.failed {
        qb.push(" AND d.processing_status = 'failed'");
    }
    if f.has_duplicates {
        qb.push(
            " AND EXISTS (SELECT 1 FROM duplicate_candidates dc
                 WHERE dc.status = 'pending'
                   AND (dc.document_id = d.id OR dc.candidate_document_id = d.id))",
        );
    }
}

pub async fn list_documents(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<(Vec<DocumentListRow>, i64), ApiError> {
    let mut count_qb =
        QueryBuilder::new("SELECT count(*) FROM documents d WHERE d.workspace_id = ");
    count_qb.push_bind(workspace_id);
    apply_filters(&mut count_qb, filters);
    let total: i64 = count_qb.build_query_scalar().fetch_one(pool).await?;

    let sort_column = match filters.sort.as_str() {
        "document_date" => "d.document_date",
        "total_amount" => "d.total_amount",
        "vendor_name" => "lower(d.vendor_name)",
        "filename" => "lower(d.original_filename)",
        "updated_at" => "d.updated_at",
        _ => "d.created_at",
    };
    let direction = if filters.direction.eq_ignore_ascii_case("asc") {
        "ASC"
    } else {
        "DESC"
    };

    let mut qb = QueryBuilder::new(
        "SELECT d.id, d.workspace_id, d.original_filename, d.document_type, d.vendor_name,
                d.document_number, d.document_date, d.due_date, d.currency, d.total_amount,
                d.payment_terms, d.processing_status, d.review_status, d.validation_status,
                d.created_at, d.approved_at,
                (SELECT count(*)::int FROM validation_results v
                    WHERE v.document_id = d.id AND v.status = 'failed') AS issue_count,
                (SELECT count(*)::int FROM validation_results v
                    WHERE v.document_id = d.id AND v.status = 'failed' AND v.severity = 'critical') AS critical_count,
                (SELECT count(*)::int FROM duplicate_candidates dc
                    WHERE dc.status = 'pending'
                      AND (dc.document_id = d.id OR dc.candidate_document_id = d.id)) AS duplicate_count,
                u.display_name AS uploaded_by_name
         FROM documents d LEFT JOIN users u ON u.id = d.uploaded_by
         WHERE d.workspace_id = ",
    );
    qb.push_bind(workspace_id);
    apply_filters(&mut qb, filters);
    qb.push(format!(
        " ORDER BY {sort_column} {direction} NULLS LAST, d.id {direction} LIMIT "
    ));
    qb.push_bind(filters.page_size);
    qb.push(" OFFSET ");
    qb.push_bind((filters.page - 1) * filters.page_size);

    let rows = qb
        .build_query_as::<DocumentListRow>()
        .fetch_all(pool)
        .await?;
    Ok((rows, total))
}

pub async fn fetch_document(
    pool: &PgPool,
    workspace_id: Uuid,
    document_id: Uuid,
) -> Result<Option<DocumentRow>, ApiError> {
    Ok(sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE id = $1 AND workspace_id = $2",
    )
    .bind(document_id)
    .bind(workspace_id)
    .fetch_optional(pool)
    .await?)
}

pub async fn fetch_document_for_update(
    conn: &mut sqlx::PgConnection,
    workspace_id: Uuid,
    document_id: Uuid,
) -> Result<Option<DocumentRow>, ApiError> {
    Ok(sqlx::query_as::<_, DocumentRow>(
        "SELECT * FROM documents WHERE id = $1 AND workspace_id = $2 FOR UPDATE",
    )
    .bind(document_id)
    .bind(workspace_id)
    .fetch_optional(conn)
    .await?)
}

pub async fn fields(pool: &PgPool, document_id: Uuid) -> Result<Vec<FieldRow>, ApiError> {
    Ok(sqlx::query_as::<_, FieldRow>(
        "SELECT id, field_key, label, original_value, current_value, confidence, confidence_basis,
                source_page, evidence, validation_status, validation_messages, human_modified, modified_at
         FROM document_fields WHERE document_id = $1 ORDER BY position NULLS LAST, field_key",
    )
    .bind(document_id)
    .fetch_all(pool)
    .await?)
}

pub async fn line_items(pool: &PgPool, document_id: Uuid) -> Result<Vec<LineItemRow>, ApiError> {
    Ok(sqlx::query_as::<_, LineItemRow>(
        "SELECT id, position, description, quantity, unit_price, tax_rate, line_total
         FROM document_line_items WHERE document_id = $1 ORDER BY position",
    )
    .bind(document_id)
    .fetch_all(pool)
    .await?)
}

pub async fn validations(
    pool: impl PgExecutor<'_>,
    document_id: Uuid,
) -> Result<Vec<ValidationRow>, ApiError> {
    Ok(sqlx::query_as::<_, ValidationRow>(
        "SELECT id, rule_id, field_key, severity, status, message, expected_value, actual_value,
                suggestion, rule_version, created_at
         FROM validation_results WHERE document_id = $1
         ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'error' THEN 1 WHEN 'warning' THEN 2 ELSE 3 END,
                  created_at",
    )
    .bind(document_id)
    .fetch_all(pool)
    .await?)
}

pub async fn extraction_runs(
    pool: &PgPool,
    document_id: Uuid,
) -> Result<Vec<ExtractionRunRow>, ApiError> {
    Ok(sqlx::query_as::<_, ExtractionRunRow>(
        "SELECT id, provider, model_name, status, attempt_number, started_at, completed_at,
                processing_duration_ms, safe_error_message
         FROM extraction_runs WHERE document_id = $1 AND NOT is_shadow ORDER BY started_at DESC LIMIT 20",
    )
    .bind(document_id)
    .fetch_all(pool)
    .await?)
}

pub async fn settings(pool: &PgPool, workspace_id: Uuid) -> Result<SettingsRow, ApiError> {
    let row = sqlx::query_as::<_, SettingsRow>(
        "SELECT default_currency, locale, review_confidence_threshold, rounding_tolerance,
                suspicious_future_days, enabled_document_types, duplicate_detection_enabled,
                duplicate_min_score
         FROM workspace_settings WHERE workspace_id = $1",
    )
    .bind(workspace_id)
    .fetch_optional(pool)
    .await?;
    row.ok_or_else(|| ApiError::Internal(anyhow::anyhow!("workspace settings missing")))
}

pub async fn audit_events(
    pool: &PgPool,
    workspace_id: Uuid,
    entity_id: Option<Uuid>,
    limit: i64,
    offset: i64,
) -> Result<Vec<AuditRow>, ApiError> {
    if let Some(entity_id) = entity_id {
        Ok(sqlx::query_as::<_, AuditRow>(
            "SELECT a.id, a.actor_id, u.display_name AS actor_name, a.entity_type, a.entity_id,
                    a.action, a.metadata, a.created_at
             FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
             WHERE a.workspace_id = $1 AND a.entity_id = $2
             ORDER BY a.created_at DESC LIMIT $3 OFFSET $4",
        )
        .bind(workspace_id)
        .bind(entity_id)
        .bind(limit)
        .bind(offset)
        .fetch_all(pool)
        .await?)
    } else {
        Ok(sqlx::query_as::<_, AuditRow>(
            "SELECT a.id, a.actor_id, u.display_name AS actor_name, a.entity_type, a.entity_id,
                    a.action, a.metadata, a.created_at
             FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
             WHERE a.workspace_id = $1
             ORDER BY a.created_at DESC LIMIT $2 OFFSET $3",
        )
        .bind(workspace_id)
        .bind(limit)
        .bind(offset)
        .fetch_all(pool)
        .await?)
    }
}

pub async fn duplicate_candidates(
    pool: &PgPool,
    workspace_id: Uuid,
    status: Option<&str>,
    document_id: Option<Uuid>,
    limit: i64,
) -> Result<Vec<DuplicateCandidateRow>, ApiError> {
    Ok(sqlx::query_as::<_, DuplicateCandidateRow>(
        "SELECT dc.id, dc.document_id, dc.candidate_document_id, dc.match_score, dc.match_reasons,
                dc.status, dc.resolved_by, dc.resolved_at, dc.created_at,
                l.original_filename AS left_filename, l.vendor_name AS left_vendor,
                l.document_number AS left_number, l.total_amount AS left_total,
                l.currency AS left_currency, l.document_date AS left_date,
                l.processing_status AS left_processing_status, l.review_status AS left_review_status,
                r.original_filename AS right_filename, r.vendor_name AS right_vendor,
                r.document_number AS right_number, r.total_amount AS right_total,
                r.currency AS right_currency, r.document_date AS right_date,
                r.processing_status AS right_processing_status, r.review_status AS right_review_status
         FROM duplicate_candidates dc
         JOIN documents l ON l.id = dc.document_id
         JOIN documents r ON r.id = dc.candidate_document_id
         WHERE dc.workspace_id = $1 AND ($2::text IS NULL OR dc.status = $2)
           AND ($4::uuid IS NULL OR $4 IN (dc.document_id, dc.candidate_document_id))
         ORDER BY CASE dc.status WHEN 'pending' THEN 0 ELSE 1 END, dc.match_score DESC, dc.created_at DESC
         LIMIT $3",
    )
    .bind(workspace_id)
    .bind(status)
    .bind(limit)
    .bind(document_id)
    .fetch_all(pool)
    .await?)
}

#[derive(Debug, Clone, FromRow)]
pub struct ExportDocumentRow {
    pub id: Uuid,
    pub original_filename: String,
    pub document_type: String,
    pub vendor_name: Option<String>,
    pub document_number: Option<String>,
    pub document_date: Option<NaiveDate>,
    pub due_date: Option<NaiveDate>,
    pub currency: Option<String>,
    pub subtotal: Option<Decimal>,
    pub tax_amount: Option<Decimal>,
    pub total_amount: Option<Decimal>,
    pub purchase_order_number: Option<String>,
    pub processing_status: String,
    pub review_status: String,
    pub validation_status: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub approved_at: Option<chrono::DateTime<chrono::Utc>>,
}

/// Why an export would be an empty file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NothingToExport {
    NoDocuments,
    NoneApproved,
    NoMatch,
    NoData,
}

impl NothingToExport {
    pub fn code(self) -> &'static str {
        match self {
            Self::NoDocuments => "export_no_documents",
            Self::NoneApproved => "export_none_approved",
            Self::NoMatch => "export_no_match",
            Self::NoData => "export_no_data",
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            Self::NoDocuments => "This workspace has no documents to export yet.",
            Self::NoneApproved => "None of the matching documents are approved yet.",
            Self::NoMatch => "No documents match these filters.",
            Self::NoData => "No data has been read from the matching documents.",
        }
    }
}

impl From<NothingToExport> for ApiError {
    fn from(reason: NothingToExport) -> Self {
        Self::NothingToExport {
            code: reason.code(),
            message: reason.message(),
        }
    }
}

/// Matching documents, and how many of them hold at least one value.
async fn count_exportable(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<(i64, i64), ApiError> {
    let mut qb = QueryBuilder::new(
        "SELECT count(*), count(*) FILTER (WHERE
             COALESCE(d.vendor_name, d.document_number, d.document_date::text,
                      d.total_amount::text) IS NOT NULL
             OR EXISTS (SELECT 1 FROM document_fields f
                        WHERE f.document_id = d.id AND btrim(f.current_value) <> '')
             OR EXISTS (SELECT 1 FROM document_line_items l WHERE l.document_id = d.id))
         FROM documents d WHERE d.workspace_id = ",
    );
    qb.push_bind(workspace_id);
    apply_filters(&mut qb, filters);
    Ok(qb.build_query_as().fetch_one(pool).await?)
}

/// The reason an export with these filters would be empty, or nothing when
/// there is data for it.
pub async fn nothing_to_export(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<Option<NothingToExport>, ApiError> {
    let (matching, with_data) = count_exportable(pool, workspace_id, filters).await?;
    if with_data > 0 {
        return Ok(None);
    }
    if matching > 0 {
        return Ok(Some(NothingToExport::NoData));
    }
    let any: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM documents WHERE workspace_id = $1)")
            .bind(workspace_id)
            .fetch_one(pool)
            .await?;
    if !any {
        return Ok(Some(NothingToExport::NoDocuments));
    }
    if filters.approved_only {
        let unapproved = DocumentFilters {
            approved_only: false,
            ..filters.clone()
        };
        if count_exportable(pool, workspace_id, &unapproved).await?.0 > 0 {
            return Ok(Some(NothingToExport::NoneApproved));
        }
    }
    Ok(Some(NothingToExport::NoMatch))
}

/// Renders the CSV for a filter, including one column per requested field.
/// Returns the file and its row count.
pub async fn export_csv(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<(String, usize), ApiError> {
    let (ids, rows): (Vec<Uuid>, Vec<_>) = export_rows(pool, workspace_id, filters)
        .await?
        .into_iter()
        .unzip();
    let values: Vec<(Uuid, String, Option<String>)> = sqlx::query_as(
        "SELECT document_id, label, current_value FROM document_fields
         WHERE document_id = ANY($1) AND label IS NOT NULL
         ORDER BY position NULLS LAST, field_key",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    let mut by_document: HashMap<Uuid, Vec<(String, String)>> = HashMap::new();
    for (id, label, value) in values {
        by_document
            .entry(id)
            .or_default()
            .push((label, value.unwrap_or_default()));
    }
    let requested: Vec<_> = ids
        .iter()
        .map(|id| by_document.remove(id).unwrap_or_default())
        .collect();
    Ok((
        docunexa_core::csv::render_csv_with_requested(&rows, &requested),
        rows.len(),
    ))
}

pub async fn export_rows(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<Vec<(Uuid, docunexa_core::csv::ExportRow)>, ApiError> {
    let mut qb = QueryBuilder::new(
        "SELECT d.id, d.original_filename, d.document_type, d.vendor_name, d.document_number,
                d.document_date, d.due_date, d.currency, d.subtotal, d.tax_amount, d.total_amount,
                d.purchase_order_number, d.processing_status, d.review_status, d.validation_status,
                d.created_at, d.approved_at
         FROM documents d WHERE d.workspace_id = ",
    );
    qb.push_bind(workspace_id);
    apply_filters(&mut qb, filters);
    qb.push(" ORDER BY d.created_at ASC, d.id ASC");
    let rows = qb
        .build_query_as::<ExportDocumentRow>()
        .fetch_all(pool)
        .await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let row = docunexa_core::csv::ExportRow {
                filename: r.original_filename,
                document_type: r.document_type,
                vendor_name: r.vendor_name.unwrap_or_default(),
                document_number: r.document_number.unwrap_or_default(),
                document_date: r.document_date.map(|d| d.to_string()).unwrap_or_default(),
                due_date: r.due_date.map(|d| d.to_string()).unwrap_or_default(),
                currency: r.currency.unwrap_or_default(),
                subtotal: r.subtotal.map(money_text).unwrap_or_default(),
                tax_amount: r.tax_amount.map(money_text).unwrap_or_default(),
                total_amount: r.total_amount.map(money_text).unwrap_or_default(),
                purchase_order_number: r.purchase_order_number.unwrap_or_default(),
                processing_status: r.processing_status,
                review_status: r.review_status,
                validation_status: r.validation_status,
                uploaded_at: r.created_at.to_rfc3339(),
                approved_at: r.approved_at.map(|d| d.to_rfc3339()).unwrap_or_default(),
            };
            (r.id, row)
        })
        .collect())
}

/// Excel, Word and PDF files are built in memory, so one file has a limit.
pub const MAX_RESULT_DOCUMENTS: usize = 2_000;

/// Key, label and value. Only requested fields have a label.
type ResultField = (String, Option<String>, Option<String>);

#[derive(FromRow)]
struct ResultDocumentRow {
    id: Uuid,
    original_filename: String,
    review_status: String,
    has_request: bool,
}

/// The extracted values of each matching document, ready to be written as any
/// file. A document with a request yields exactly what was requested, in that
/// order; one without yields the standard fields and line items. Returns one
/// document more than the limit when there are too many.
pub async fn results(
    pool: &PgPool,
    workspace_id: Uuid,
    filters: &DocumentFilters,
) -> Result<Vec<DocumentResult>, ApiError> {
    let mut qb = QueryBuilder::new(
        "SELECT d.id, d.original_filename, d.review_status,
                d.extraction_instructions IS NOT NULL AS has_request
         FROM documents d WHERE d.workspace_id = ",
    );
    qb.push_bind(workspace_id);
    apply_filters(&mut qb, filters);
    qb.push(" ORDER BY d.created_at ASC, d.id ASC LIMIT ");
    qb.push_bind(MAX_RESULT_DOCUMENTS as i64 + 1);
    let documents = qb
        .build_query_as::<ResultDocumentRow>()
        .fetch_all(pool)
        .await?;
    if documents.len() > MAX_RESULT_DOCUMENTS {
        return Ok(documents
            .into_iter()
            .map(|d| to_result(d, Vec::new(), Vec::new()))
            .collect());
    }
    let ids: Vec<Uuid> = documents.iter().map(|d| d.id).collect();

    let mut fields: HashMap<Uuid, Vec<ResultField>> = HashMap::new();
    let rows: Vec<(Uuid, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT document_id, field_key, label, current_value FROM document_fields
         WHERE document_id = ANY($1) ORDER BY position NULLS LAST, field_key",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    for (id, key, label, value) in rows {
        fields.entry(id).or_default().push((key, label, value));
    }
    let mut items: HashMap<Uuid, Vec<LineItemRow>> = HashMap::new();
    #[derive(FromRow)]
    struct OwnedLineItem {
        document_id: Uuid,
        #[sqlx(flatten)]
        item: LineItemRow,
    }
    let rows: Vec<OwnedLineItem> = sqlx::query_as(
        "SELECT document_id, id, position, description, quantity, unit_price, tax_rate, line_total
         FROM document_line_items WHERE document_id = ANY($1) ORDER BY position",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    for row in rows {
        items.entry(row.document_id).or_default().push(row.item);
    }
    Ok(documents
        .into_iter()
        .map(|d| {
            let fields = fields.remove(&d.id).unwrap_or_default();
            let items = items.remove(&d.id).unwrap_or_default();
            to_result(d, fields, items)
        })
        .collect())
}

fn to_result(
    document: ResultDocumentRow,
    fields: Vec<ResultField>,
    items: Vec<LineItemRow>,
) -> DocumentResult {
    let text =
        |value: Option<Decimal>| value.map(|v| v.normalize().to_string()).unwrap_or_default();
    let mut entries: Vec<Entry> = Vec::new();
    if document.has_request {
        entries.extend(
            fields
                .into_iter()
                .filter_map(|(_, label, value)| Some((label?, value.unwrap_or_default())))
                .map(|(label, value)| Entry {
                    label,
                    value: output_value(&value),
                }),
        );
    } else {
        for key in docunexa_core::extraction::canonical_field_keys() {
            let value = fields
                .iter()
                .find(|(k, _, _)| k == key)
                .and_then(|(_, _, v)| v.clone())
                .unwrap_or_default();
            entries.push(Entry {
                label: standard_label(key),
                value: OutputValue::Text(value),
            });
        }
        if !items.is_empty() {
            entries.push(Entry {
                label: "Line items".into(),
                value: OutputValue::Table(Table {
                    columns: [
                        "Description",
                        "Quantity",
                        "Unit price",
                        "Tax rate",
                        "Line total",
                    ]
                    .map(String::from)
                    .to_vec(),
                    rows: items
                        .into_iter()
                        .map(|i| {
                            vec![
                                i.description,
                                text(i.quantity),
                                text(i.unit_price),
                                text(i.tax_rate),
                                text(i.line_total),
                            ]
                        })
                        .collect(),
                }),
            });
        }
    }
    DocumentResult {
        filename: document.original_filename,
        review_status: crate::routes::review_label(&document.review_status).to_string(),
        entries,
    }
}

/// `purchase_order_number` becomes "Purchase order number".
fn standard_label(key: &str) -> String {
    let mut label = key.replace('_', " ");
    if let Some(first) = label.get_mut(0..1) {
        first.make_ascii_uppercase();
    }
    label
}
