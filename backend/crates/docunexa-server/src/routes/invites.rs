//! Invitations to a workspace. There is no outgoing email, so the person who
//! invites gets a link to pass on. Holding the link is not enough: it only
//! works for the address it was made for.

use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, Path, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use docunexa_core::models::WorkspaceRole;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

use crate::auth::{self, AuthContext, workspace_cookie_header};
use crate::error::{ApiError, ApiResult, FieldError};
use crate::routes::auth::{client_key, enforce};
use crate::routes::{require_manage, require_workspace};
use crate::services::audit;
use crate::state::AppState;

const VALID_DAYS: i64 = 7;
const MAX_OPEN_INVITES: i64 = 200;

pub fn router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/workspaces/invites", get(list_invites).post(create_invite))
        .route("/workspaces/invites/{id}", delete(revoke_invite))
        .route("/invites/preview", post(preview_invite))
        .route("/invites/accept", post(accept_invite))
}

#[derive(Serialize, FromRow)]
pub struct InviteDto {
    pub id: Uuid,
    pub email: String,
    pub role: String,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub invited_by_name: Option<String>,
}

async fn list_invites(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
) -> ApiResult<Json<Vec<InviteDto>>> {
    require_manage(&ctx)?;
    let workspace = require_workspace(&ctx)?;
    let rows = sqlx::query_as::<_, InviteDto>(
        "SELECT i.id, i.email, i.role, i.expires_at, i.created_at,
                u.display_name AS invited_by_name
         FROM workspace_invites i LEFT JOIN users u ON u.id = i.invited_by
         WHERE i.workspace_id = $1 AND i.expires_at > now() ORDER BY i.created_at DESC",
    )
    .bind(workspace.workspace_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
pub struct CreateInviteRequest {
    pub email: String,
    pub role: String,
}

async fn create_invite(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Json(body): Json<CreateInviteRequest>,
) -> ApiResult<Response> {
    enforce(
        &state.limiter,
        &format!("invite:{}", ctx.user.id),
        100,
        3600,
    )?;
    require_manage(&ctx)?;
    let workspace = require_workspace(&ctx)?;
    if workspace.is_demo {
        return Err(ApiError::Forbidden(
            "The demo workspace is private to you. Create an account to invite people.".into(),
        ));
    }
    let email = body.email.trim().to_lowercase();
    if !auth::validate_email(&email) {
        return Err(ApiError::Validation(vec![FieldError::new(
            "email",
            "Enter a valid email address.",
        )]));
    }
    let role = WorkspaceRole::parse(&body.role)
        .ok()
        .filter(|r| *r != WorkspaceRole::Owner)
        .ok_or_else(|| {
            ApiError::Validation(vec![FieldError::new(
                "role",
                "Choose admin, member or reviewer.",
            )])
        })?;
    let (member, open): (bool, i64) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM workspace_members m JOIN users u ON u.id = m.user_id
                        WHERE m.workspace_id = $1 AND u.email = $2),
                (SELECT count(*) FROM workspace_invites
                 WHERE workspace_id = $1 AND expires_at > now())",
    )
    .bind(workspace.workspace_id)
    .bind(&email)
    .fetch_one(&state.pool)
    .await?;
    if member {
        return Err(ApiError::Conflict(
            "This person is already a member of the workspace.".into(),
        ));
    }
    if open >= MAX_OPEN_INVITES {
        return Err(ApiError::Conflict(
            "There are too many open invitations. Cancel some first.".into(),
        ));
    }
    let token = auth::new_session_token();
    let expires_at = Utc::now() + chrono::Duration::days(VALID_DAYS);
    let mut tx = state.pool.begin().await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO workspace_invites
         (id, workspace_id, email, role, token_hash, invited_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (workspace_id, email) DO UPDATE SET
            role = EXCLUDED.role, token_hash = EXCLUDED.token_hash,
            invited_by = EXCLUDED.invited_by, expires_at = EXCLUDED.expires_at,
            created_at = now()
         RETURNING id",
    )
    .bind(Uuid::new_v4())
    .bind(workspace.workspace_id)
    .bind(&email)
    .bind(role.as_str())
    .bind(auth::sha256_hex(&token))
    .bind(ctx.user.id)
    .bind(expires_at)
    .fetch_one(&mut *tx)
    .await?;
    audit::record(
        &mut *tx,
        workspace.workspace_id,
        Some(ctx.user.id),
        "member",
        None,
        "member.invited",
        json!({"email": email, "role": role.as_str()}),
    )
    .await?;
    tx.commit().await?;
    // After "#", so the secret never reaches a server log.
    let mut response = (
        StatusCode::CREATED,
        Json(json!({"id": id, "path": format!("/invite#{token}"), "expires_at": expires_at})),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

async fn revoke_invite(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    require_manage(&ctx)?;
    let workspace = require_workspace(&ctx)?;
    let mut tx = state.pool.begin().await?;
    let email: Option<String> = sqlx::query_scalar(
        "DELETE FROM workspace_invites WHERE id = $1 AND workspace_id = $2 RETURNING email",
    )
    .bind(id)
    .bind(workspace.workspace_id)
    .fetch_optional(&mut *tx)
    .await?;
    let email = email.ok_or_else(|| ApiError::NotFound("Invitation not found.".into()))?;
    audit::record(
        &mut *tx,
        workspace.workspace_id,
        Some(ctx.user.id),
        "member",
        None,
        "member.invite_revoked",
        json!({"email": email}),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct InviteToken {
    pub token: String,
}

fn unusable() -> ApiError {
    ApiError::NotFound("This invitation has expired, was cancelled or was already used.".into())
}

/// Shows someone who is not signed in yet what the link is for.
async fn preview_invite(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<InviteToken>,
) -> ApiResult<Json<serde_json::Value>> {
    enforce(
        &state.limiter,
        &format!("invite-ip:{}", client_key(&state.config, addr, &headers)),
        120,
        3600,
    )?;
    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT w.name, i.email, i.role FROM workspace_invites i
         JOIN workspaces w ON w.id = i.workspace_id
         WHERE i.token_hash = $1 AND i.expires_at > now()",
    )
    .bind(auth::sha256_hex(&body.token))
    .fetch_optional(&state.pool)
    .await?;
    let (workspace_name, email, role) = row.ok_or_else(unusable)?;
    Ok(Json(json!({
        "workspace_name": workspace_name, "email": email, "role": role,
    })))
}

async fn accept_invite(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Json(body): Json<InviteToken>,
) -> ApiResult<Response> {
    enforce(
        &state.limiter,
        &format!("invite-accept:{}", ctx.user.id),
        60,
        3600,
    )?;
    let mut tx = state.pool.begin().await?;
    // Deleting the row makes the link work once, even for two clicks at a time.
    let row: Option<(Uuid, String, String, Option<Uuid>)> = sqlx::query_as(
        "DELETE FROM workspace_invites WHERE token_hash = $1 AND expires_at > now()
         RETURNING workspace_id, email, role, invited_by",
    )
    .bind(auth::sha256_hex(&body.token))
    .fetch_optional(&mut *tx)
    .await?;
    let (workspace_id, email, role, invited_by) = row.ok_or_else(unusable)?;
    if email != ctx.user.email.to_lowercase() {
        // Leaving without a commit keeps the invitation for the right person.
        return Err(ApiError::Forbidden(format!(
            "This invitation is for {email}. Sign in with that address to accept it."
        )));
    }
    // The link is only as good as the standing of the person who sent it. An
    // invitation must not outlive the membership it came from: if its author has
    // since been removed from the workspace, or demoted below the roles that may
    // invite, the link grants nothing. Without this a removed admin could leave a
    // working invitation to an address they control and walk back in.
    let inviter_may_invite = match invited_by {
        Some(inviter) => {
            let role: Option<String> = sqlx::query_scalar(
                "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
            )
            .bind(workspace_id)
            .bind(inviter)
            .fetch_optional(&mut *tx)
            .await?;
            role.and_then(|r| WorkspaceRole::parse(&r).ok())
                .is_some_and(WorkspaceRole::can_manage_workspace)
        }
        None => false,
    };
    if !inviter_may_invite {
        // Commit the deletion: the link is void and should not linger for retry.
        tx.commit().await?;
        return Err(unusable());
    }
    let joined = sqlx::query(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING",
    )
    .bind(workspace_id)
    .bind(ctx.user.id)
    .bind(&role)
    .execute(&mut *tx)
    .await?;
    // Someone who is already a member keeps their role and has not joined.
    if joined.rows_affected() == 1 {
        audit::record(
            &mut *tx,
            workspace_id,
            Some(ctx.user.id),
            "member",
            Some(ctx.user.id),
            "member.joined",
            json!({"role": role}),
        )
        .await?;
    }
    tx.commit().await?;
    let mut response = Json(json!({"workspace_id": workspace_id})).into_response();
    response.headers_mut().append(
        header::SET_COOKIE,
        HeaderValue::from_str(&workspace_cookie_header(&state.config, workspace_id))
            .map_err(|_| ApiError::Internal(anyhow::anyhow!("cookie")))?,
    );
    Ok(response)
}
