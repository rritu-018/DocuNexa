//! Notices when the AI keeps failing. Documents are still read by the built-in
//! rules then, so without this nobody would know.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use sqlx::PgPool;
use uuid::Uuid;

use crate::services::mail;
use crate::state::AppState;

/// Documents in a row that the AI did not answer before it counts as failing.
pub const FAILING_AFTER: i64 = 3;
const ALERT_EVERY: Duration = Duration::from_secs(6 * 3600);

/// How many documents of the last day fell back to the rules since the AI last
/// answered. For one workspace, or for the whole site.
pub async fn failures_in_a_row(
    pool: &PgPool,
    workspace_id: Option<Uuid>,
) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT count(*) FROM audit_events a
         WHERE a.action = 'processing.ai_fallback'
           AND ($1::uuid IS NULL OR a.workspace_id = $1)
           AND a.created_at > GREATEST(
             now() - interval '24 hours',
             (SELECT max(r.completed_at) FROM extraction_runs r
              JOIN documents d ON d.id = r.document_id
              WHERE r.status = 'succeeded' AND r.provider <> 'deterministic-rules-v1'
                AND NOT r.is_shadow AND ($1::uuid IS NULL OR d.workspace_id = $1)))",
    )
    .bind(workspace_id)
    .fetch_one(pool)
    .await
}

/// Called after a document fell back to the rules. Tells the person who runs
/// the site, at most every six hours.
pub async fn alert_if_failing(state: &AppState, reason: &str) {
    let failures = match failures_in_a_row(&state.pool, None).await {
        Ok(failures) => failures,
        Err(err) => {
            tracing::warn!(error = %err, "could not count AI failures");
            return;
        }
    };
    if failures < FAILING_AFTER {
        return;
    }
    tracing::error!(
        failures,
        reason,
        "the AI keeps failing; documents are read by the built-in rules"
    );
    let (Some(smtp), Some(to)) = (&state.config.smtp, &state.config.alert_email) else {
        return;
    };
    static LAST: Mutex<Option<Instant>> = Mutex::new(None);
    {
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        if last.is_some_and(|at| at.elapsed() < ALERT_EVERY) {
            return;
        }
        *last = Some(Instant::now());
    }
    let body = format!(
        "The AI has not answered the last {failures} documents on {}.\n\n\
         Last error: {reason}\n\
         Model: {}\n\n\
         Documents are still processed, but only by the built-in rules. Check the AI \
         account's status, quota and model name.\n",
        state.config.public_origin, state.config.openai_model,
    );
    if let Err(err) = mail::send(smtp, to, "DocuNexa: the AI is not answering", body).await {
        tracing::error!(error = %err, "could not send the AI alert");
    }
}
