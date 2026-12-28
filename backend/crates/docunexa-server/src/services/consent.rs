//! What a workspace allows its documents to be used for. No row means nothing
//! is allowed.

use sqlx::{PgConnection, PgPool, Row};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrainingScope {
    None,
    /// Documents may train a model that only this workspace uses.
    OwnModelOnly,
    /// Documents may train the model every workspace uses.
    SharedModel,
}

impl TrainingScope {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "none" => Some(Self::None),
            "own_model_only" => Some(Self::OwnModelOnly),
            "shared_model" => Some(Self::SharedModel),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::OwnModelOnly => "own_model_only",
            Self::SharedModel => "shared_model",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AiConsent {
    pub external_api_allowed: bool,
    pub training_scope: TrainingScope,
}

pub async fn load(pool: &PgPool, workspace_id: Uuid) -> Result<AiConsent, sqlx::Error> {
    let row = sqlx::query(
        "SELECT external_api_allowed, training_scope FROM workspace_ai_consent
         WHERE workspace_id = $1",
    )
    .bind(workspace_id)
    .fetch_optional(pool)
    .await?;
    Ok(match row {
        Some(row) => AiConsent {
            external_api_allowed: row.get("external_api_allowed"),
            training_scope: TrainingScope::parse(row.get("training_scope"))
                .unwrap_or(TrainingScope::None),
        },
        None => AiConsent {
            external_api_allowed: false,
            training_scope: TrainingScope::None,
        },
    })
}

/// Saves the choices that are given and removes training examples the workspace
/// no longer allows. Models already trained on them are not changed.
pub async fn save(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    decided_by: Uuid,
    external_api_allowed: Option<bool>,
    training_scope: Option<TrainingScope>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO workspace_ai_consent
         (workspace_id, external_api_allowed, training_scope, decided_by)
         VALUES ($1, COALESCE($2, FALSE), COALESCE($3, 'none'), $4)
         ON CONFLICT (workspace_id) DO UPDATE SET
            external_api_allowed = COALESCE($2, workspace_ai_consent.external_api_allowed),
            training_scope = COALESCE($3, workspace_ai_consent.training_scope),
            decided_by = $4, decided_at = now()",
    )
    .bind(workspace_id)
    .bind(external_api_allowed)
    .bind(training_scope.map(TrainingScope::as_str))
    .bind(decided_by)
    .execute(&mut *conn)
    .await?;
    if let Some(scope) = training_scope
        && scope != TrainingScope::SharedModel
    {
        sqlx::query(
            "DELETE FROM training_examples e USING documents d, training_datasets s
             WHERE d.id = e.document_id AND s.id = e.dataset_id AND d.workspace_id = $1
               AND ($2 OR s.workspace_id IS NULL)",
        )
        .bind(workspace_id)
        .bind(scope == TrainingScope::None)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}
