use std::collections::BTreeSet;
use std::str::FromStr;
use std::sync::Arc;

use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use docunexa_core::extraction::CURRENCY_CODES;
use docunexa_core::models::DocumentType;
use rust_decimal::Decimal;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use crate::auth::AuthContext;
use crate::error::{ApiError, ApiResult, FieldError};
use crate::routes::auth::enforce;
use crate::routes::require_manage;
use crate::services::consent::{self, TrainingScope};
use crate::services::{ai_health, audit, documents};
use crate::state::AppState;

pub fn router() -> Router<Arc<AppState>> {
    Router::new().route("/settings", get(get_settings).patch(update_settings))
}

#[derive(serde::Serialize)]
pub struct ProviderStatus {
    pub configured: bool,
    pub label: String,
    pub model: Option<String>,
    pub mode: String,
    pub note: String,
    /// The AI did not answer the last few documents of this workspace.
    pub failing: bool,
}

#[derive(serde::Serialize)]
pub struct SettingsResponse {
    pub workspace_id: Uuid,
    pub workspace_name: String,
    pub is_demo: bool,
    pub role: String,
    pub default_currency: String,
    pub locale: String,
    pub review_confidence_threshold: f64,
    pub rounding_tolerance: String,
    pub suspicious_future_days: i32,
    pub enabled_document_types: Vec<String>,
    pub duplicate_detection_enabled: bool,
    pub duplicate_min_score: i32,
    pub external_api_allowed: bool,
    pub training_scope: String,
    pub provider: ProviderStatus,
    pub storage_backend: String,
    pub max_upload_mb: usize,
    pub max_files_per_upload: usize,
    pub document_types: Vec<DocumentTypeOption>,
}

#[derive(serde::Serialize)]
pub struct DocumentTypeOption {
    pub value: String,
    pub label: String,
}

async fn build_settings_response(
    state: &AppState,
    ctx: &AuthContext,
) -> ApiResult<SettingsResponse> {
    let workspace = crate::routes::require_workspace(ctx)?;
    let row = documents::settings(&state.pool, workspace.workspace_id).await?;
    let ai_consent = consent::load(&state.pool, workspace.workspace_id).await?;
    let provider = if state.providers.ai_configured() && !ai_consent.external_api_allowed {
        ProviderStatus {
            configured: true,
            label: "deterministic-rules-v1".into(),
            model: None,
            mode: "deterministic".into(),
            failing: false,
            note: "AI extraction is available but this workspace has not allowed it, so the built-in rules read every document."
                .into(),
        }
    } else if state.providers.ai_configured() {
        ProviderStatus {
            configured: true,
            label: "openai-compatible".into(),
            model: Some(match &state.config.backup_model {
                Some(backup) => {
                    format!("{}, backup {}", state.config.openai_model, backup.model)
                }
                None => state.config.openai_model.clone(),
            }),
            mode: "ai".into(),
            failing: ai_health::failures_in_a_row(&state.pool, Some(workspace.workspace_id))
                .await?
                >= ai_health::FAILING_AFTER,
            note: "AI extraction is enabled. If a provider call fails, DocuNexa falls back to deterministic rules and labels the result."
                .into(),
        }
    } else {
        ProviderStatus {
            configured: false,
            label: "deterministic-rules-v1".into(),
            model: None,
            mode: "deterministic".into(),
            failing: false,
            note: "No AI credentials are configured. Extraction uses deterministic label matching from the OCR text and is labelled as heuristic in review."
                .into(),
        }
    };
    Ok(SettingsResponse {
        workspace_id: workspace.workspace_id,
        workspace_name: workspace.workspace_name.clone(),
        is_demo: workspace.is_demo,
        role: workspace.role.as_str().to_string(),
        default_currency: row.default_currency,
        locale: row.locale,
        review_confidence_threshold: row
            .review_confidence_threshold
            .to_string()
            .parse()
            .unwrap_or(0.65),
        rounding_tolerance: row.rounding_tolerance.normalize().to_string(),
        suspicious_future_days: row.suspicious_future_days,
        enabled_document_types: row.enabled_document_types,
        duplicate_detection_enabled: row.duplicate_detection_enabled,
        duplicate_min_score: row.duplicate_min_score,
        external_api_allowed: ai_consent.external_api_allowed,
        training_scope: ai_consent.training_scope.as_str().into(),
        provider,
        storage_backend: state.storage.backend_name().to_string(),
        max_upload_mb: state.config.max_upload_bytes / (1024 * 1024),
        max_files_per_upload: state.config.max_files_per_upload,
        document_types: DocumentType::ALL
            .iter()
            .map(|t| DocumentTypeOption {
                value: t.as_str().into(),
                label: t.label().into(),
            })
            .collect(),
    })
}

async fn get_settings(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
) -> ApiResult<Json<SettingsResponse>> {
    Ok(Json(build_settings_response(&state, &ctx).await?))
}

#[derive(Deserialize)]
pub struct UpdateSettingsRequest {
    pub workspace_name: Option<String>,
    pub default_currency: Option<String>,
    pub locale: Option<String>,
    pub review_confidence_threshold: Option<f64>,
    pub rounding_tolerance: Option<String>,
    pub suspicious_future_days: Option<i32>,
    pub enabled_document_types: Option<Vec<String>>,
    pub duplicate_detection_enabled: Option<bool>,
    pub duplicate_min_score: Option<i32>,
    pub external_api_allowed: Option<bool>,
    pub training_scope: Option<String>,
}

async fn update_settings(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Json(body): Json<UpdateSettingsRequest>,
) -> ApiResult<Json<SettingsResponse>> {
    enforce(
        &state.limiter,
        &format!("update-settings:{}", ctx.user.id),
        30,
        3600,
    )?;
    require_manage(&ctx)?;
    let workspace = crate::routes::require_workspace(&ctx)?;
    let name = body.workspace_name.as_deref().map(str::trim);
    if let Some(name) = name
        && (name.is_empty() || name.chars().count() > 120)
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "workspace_name",
            "Use a workspace name between 1 and 120 characters.",
        )]));
    }
    if let Some(currency) = &body.default_currency
        && !CURRENCY_CODES
            .iter()
            .any(|c| c.eq_ignore_ascii_case(currency))
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "default_currency",
            "Use a known three-letter currency code, such as INR or USD.",
        )]));
    }
    if let Some(locale) = &body.locale
        && (locale.is_empty()
            || locale.len() > 35
            || !locale
                .split('-')
                .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric())))
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "locale",
            "Use a language tag such as en-US.",
        )]));
    }
    if let Some(threshold) = body.review_confidence_threshold
        && !(0.0..=1.0).contains(&threshold)
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "review_confidence_threshold",
            "Threshold must be between 0 and 1.",
        )]));
    }
    let tolerance = match &body.rounding_tolerance {
        Some(value) => {
            let parsed = Decimal::from_str(value).map_err(|_| {
                ApiError::Validation(vec![FieldError::new(
                    "rounding_tolerance",
                    "Use a decimal value such as 0.02.",
                )])
            })?;
            if parsed < Decimal::ZERO || parsed > Decimal::from(100) {
                return Err(ApiError::Validation(vec![FieldError::new(
                    "rounding_tolerance",
                    "Tolerance must be between 0 and 100.",
                )]));
            }
            Some(parsed)
        }
        None => None,
    };
    if let Some(days) = body.suspicious_future_days
        && !(0..=3650).contains(&days)
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "suspicious_future_days",
            "Choose between 0 and 3650 days.",
        )]));
    }
    if let Some(score) = body.duplicate_min_score
        && !(1..=100).contains(&score)
    {
        return Err(ApiError::Validation(vec![FieldError::new(
            "duplicate_min_score",
            "Choose a score between 1 and 100.",
        )]));
    }
    if let Some(types) = &body.enabled_document_types {
        if types.is_empty() {
            return Err(ApiError::Validation(vec![FieldError::new(
                "enabled_document_types",
                "At least one document type must be enabled.",
            )]));
        }
        for t in types {
            if DocumentType::parse(t).is_err() {
                return Err(ApiError::Validation(vec![FieldError::new(
                    "enabled_document_types",
                    format!("Unknown document type: {t}"),
                )]));
            }
        }
    }
    let training_scope = match body.training_scope.as_deref().map(TrainingScope::parse) {
        Some(None) => {
            return Err(ApiError::Validation(vec![FieldError::new(
                "training_scope",
                "Choose none, own_model_only or shared_model.",
            )]));
        }
        Some(scope) => scope,
        None => None,
    };

    // The page sends every setting, so what changed is found by comparing.
    let old = documents::settings(&state.pool, workspace.workspace_id).await?;
    let old_consent = consent::load(&state.pool, workspace.workspace_id).await?;
    let external_api_allowed = body
        .external_api_allowed
        .filter(|v| *v != old_consent.external_api_allowed);
    let training_scope = training_scope.filter(|v| *v != old_consent.training_scope);
    let default_currency = body.default_currency.as_ref().map(|c| c.to_uppercase());
    let mut changed = Vec::new();
    let mut compare = |key: &'static str, differs: bool| {
        if differs {
            changed.push(key);
        }
    };
    compare(
        "workspace_name",
        name.is_some_and(|v| v != workspace.workspace_name),
    );
    compare(
        "default_currency",
        default_currency
            .as_ref()
            .is_some_and(|v| *v != old.default_currency),
    );
    compare(
        "locale",
        body.locale.as_ref().is_some_and(|v| *v != old.locale),
    );
    compare(
        "review_confidence_threshold",
        body.review_confidence_threshold.is_some_and(|v| {
            let before: f64 = old
                .review_confidence_threshold
                .to_string()
                .parse()
                .unwrap_or(f64::NAN);
            // Stored with fewer digits than a float has.
            (v - before).abs() > 1e-6 || before.is_nan()
        }),
    );
    compare(
        "rounding_tolerance",
        tolerance.is_some_and(|v| v != old.rounding_tolerance),
    );
    compare(
        "suspicious_future_days",
        body.suspicious_future_days
            .is_some_and(|v| v != old.suspicious_future_days),
    );
    compare(
        "enabled_document_types",
        body.enabled_document_types.as_ref().is_some_and(|new| {
            let set = |types: &[String]| types.iter().cloned().collect::<BTreeSet<_>>();
            set(new) != set(&old.enabled_document_types)
        }),
    );
    compare(
        "duplicate_detection_enabled",
        body.duplicate_detection_enabled
            .is_some_and(|v| v != old.duplicate_detection_enabled),
    );
    compare(
        "duplicate_min_score",
        body.duplicate_min_score
            .is_some_and(|v| v != old.duplicate_min_score),
    );

    let mut tx = state.pool.begin().await?;
    if external_api_allowed.is_some() || training_scope.is_some() {
        consent::save(
            &mut tx,
            workspace.workspace_id,
            ctx.user.id,
            external_api_allowed,
            training_scope,
        )
        .await?;
        audit::record(
            &mut *tx,
            workspace.workspace_id,
            Some(ctx.user.id),
            "workspace",
            Some(workspace.workspace_id),
            "ai_consent.updated",
            json!({
                "external_api_allowed": external_api_allowed,
                "training_scope": training_scope.map(TrainingScope::as_str),
            }),
        )
        .await?;
    }
    if let Some(name) = name {
        sqlx::query("UPDATE workspaces SET name = $1, updated_at = now() WHERE id = $2")
            .bind(name)
            .bind(workspace.workspace_id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query(
        "UPDATE workspace_settings SET
            default_currency = COALESCE($1, default_currency),
            locale = COALESCE($2, locale),
            review_confidence_threshold = COALESCE($3, review_confidence_threshold),
            rounding_tolerance = COALESCE($4, rounding_tolerance),
            suspicious_future_days = COALESCE($5, suspicious_future_days),
            enabled_document_types = COALESCE($6, enabled_document_types),
            duplicate_detection_enabled = COALESCE($7, duplicate_detection_enabled),
            duplicate_min_score = COALESCE($8, duplicate_min_score),
            updated_at = now()
         WHERE workspace_id = $9",
    )
    .bind(&default_currency)
    .bind(&body.locale)
    .bind(body.review_confidence_threshold)
    .bind(tolerance)
    .bind(body.suspicious_future_days)
    .bind(&body.enabled_document_types)
    .bind(body.duplicate_detection_enabled)
    .bind(body.duplicate_min_score)
    .bind(workspace.workspace_id)
    .execute(&mut *tx)
    .await?;

    if !changed.is_empty() {
        audit::record(
            &mut *tx,
            workspace.workspace_id,
            Some(ctx.user.id),
            "workspace",
            Some(workspace.workspace_id),
            "settings.updated",
            json!({"changed": changed}),
        )
        .await?;
    }
    tx.commit().await?;

    let updated_ctx = AuthContext {
        workspace: Some(crate::auth::Membership {
            workspace_name: name.unwrap_or(&workspace.workspace_name).to_string(),
            ..workspace.clone()
        }),
        ..ctx
    };
    Ok(Json(build_settings_response(&state, &updated_ctx).await?))
}
