use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;

use axum::extract::{ConnectInfo, DefaultBodyLimit, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use docunexa_core::models::WorkspaceRole;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::Row;
use uuid::Uuid;

use crate::auth::{
    self, AuthContext, Membership, SessionCookie, clear_session_cookie_header,
    clear_workspace_cookie_header, consume_password_reset, create_password_reset, create_session,
    hash_password, session_cookie_header, verify_password, workspace_cookie_header,
};
use crate::config::Config;
use crate::error::{ApiError, ApiResult, FieldError};
use crate::rate_limit::RateLimiter;
use crate::services::audit;
use crate::services::mail;
use crate::services::seed;
use crate::state::AppState;

pub fn router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/auth/signup", post(signup))
        .route("/auth/login", post(login))
        .route("/auth/logout", post(logout))
        .route("/auth/me", get(me))
        .route("/auth/active-workspace", post(set_active_workspace))
        .route("/auth/forgot-password", post(forgot_password))
        .route("/auth/reset-password", post(reset_password))
        .route("/auth/change-password", post(change_password))
        .route("/demo/start", post(start_demo))
        // Open to anyone, so nobody can make the server hold a large body.
        .layer(DefaultBodyLimit::max(16 * 1024))
}

#[derive(Serialize, Clone)]
pub struct UserDto {
    pub id: Uuid,
    pub email: String,
    pub display_name: String,
}

#[derive(Serialize, Clone)]
pub struct MembershipDto {
    pub workspace_id: Uuid,
    pub workspace_name: String,
    pub role: String,
    pub is_demo: bool,
}

#[derive(Serialize)]
pub struct MeResponse {
    pub user: UserDto,
    pub memberships: Vec<MembershipDto>,
    pub active_workspace_id: Option<Uuid>,
}

fn membership_dto(m: &Membership) -> MembershipDto {
    MembershipDto {
        workspace_id: m.workspace_id,
        workspace_name: m.workspace_name.clone(),
        role: m.role.as_str().to_string(),
        is_demo: m.is_demo,
    }
}

pub fn me_response(ctx: &AuthContext) -> MeResponse {
    MeResponse {
        user: UserDto {
            id: ctx.user.id,
            email: ctx.user.email.clone(),
            display_name: ctx.user.display_name.clone(),
        },
        memberships: ctx.memberships.iter().map(membership_dto).collect(),
        active_workspace_id: ctx.workspace.as_ref().map(|w| w.workspace_id),
    }
}

#[derive(Deserialize)]
pub struct SignupRequest {
    pub email: String,
    pub password: String,
    pub display_name: String,
    pub workspace_name: Option<String>,
}

async fn signup(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<SignupRequest>,
) -> ApiResult<Response> {
    let email = body.email.trim().to_lowercase();
    enforce(&state.limiter, &format!("signup-email:{email}"), 10, 3600)?;
    enforce(
        &state.limiter,
        &format!("signup:{}", client_key(&state.config, addr, &headers)),
        30,
        3600,
    )?;
    let display_name = body.display_name.trim().to_string();
    let workspace_name = body
        .workspace_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("{}'s workspace", display_name));

    let mut errors = Vec::new();
    if !auth::validate_email(&email) {
        errors.push(FieldError::new("email", "Enter a valid email address."));
    }
    errors.extend(auth::validate_password(&body.password));
    if display_name.is_empty() || display_name.chars().count() > 120 {
        errors.push(FieldError::new(
            "display_name",
            "Use a name between 1 and 120 characters.",
        ));
    }
    if workspace_name.chars().count() > 120 {
        errors.push(FieldError::new(
            "workspace_name",
            "Workspace name is too long.",
        ));
    }
    if !errors.is_empty() {
        return Err(ApiError::Validation(errors));
    }

    let password_hash = hash_password(body.password).await?;
    let user_id = Uuid::new_v4();
    let workspace_id = Uuid::new_v4();
    let mut tx = state.pool.begin().await?;
    let inserted = sqlx::query(
        "INSERT INTO users (id, email, password_hash, display_name) VALUES ($1, $2, $3, $4)",
    )
    .bind(user_id)
    .bind(&email)
    .bind(&password_hash)
    .bind(&display_name)
    .execute(&mut *tx)
    .await;
    if let Err(err) = inserted {
        if let sqlx::Error::Database(db) = &err
            && db.is_unique_violation()
        {
            return Err(ApiError::Conflict(
                "An account with that email already exists.".into(),
            ));
        }
        return Err(err.into());
    }
    sqlx::query("INSERT INTO workspaces (id, name, owner_id) VALUES ($1, $2, $3)")
        .bind(workspace_id)
        .bind(&workspace_name)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
    )
    .bind(workspace_id)
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("INSERT INTO workspace_settings (workspace_id) VALUES ($1)")
        .bind(workspace_id)
        .execute(&mut *tx)
        .await?;
    audit::record(
        &mut *tx,
        workspace_id,
        Some(user_id),
        "workspace",
        Some(workspace_id),
        "workspace.created",
        json!({}),
    )
    .await?;
    tx.commit().await?;

    let session =
        create_session(&state.pool, user_id, None, state.config.session_ttl_hours).await?;
    let ctx = AuthContext {
        user: auth::AuthUser {
            id: user_id,
            email: email.clone(),
            display_name: display_name.clone(),
        },
        memberships: vec![Membership {
            workspace_id,
            workspace_name: workspace_name.clone(),
            role: WorkspaceRole::Owner,
            is_demo: false,
        }],
        workspace: Some(Membership {
            workspace_id,
            workspace_name,
            role: WorkspaceRole::Owner,
            is_demo: false,
        }),
        session_token: Some(session.value.clone()),
    };
    let mut response = (StatusCode::CREATED, Json(me_response(&ctx))).into_response();
    set_session_cookies(&state, &mut response, &session, workspace_id)?;
    Ok(response)
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

async fn login(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<LoginRequest>,
) -> ApiResult<Response> {
    let email = body.email.trim().to_lowercase();
    let visitor = client_key(&state.config, addr, &headers);
    enforce(&state.limiter, &format!("login-ip:{visitor}"), 300, 900)?;
    // Per email and address, so a stranger's wrong guesses do not lock the
    // owner out. The wider limit stops guessing from many addresses. Both are
    // cleared by a correct password, so only failures add up.
    let attempts = format!("login:{visitor}:{email}");
    let all_attempts = format!("login-email:{email}");
    enforce(&state.limiter, &attempts, 8, 900)?;
    enforce(&state.limiter, &all_attempts, 100, 900)?;

    let row =
        sqlx::query("SELECT id, email, display_name, password_hash FROM users WHERE email = $1")
            .bind(&email)
            .fetch_optional(&state.pool)
            .await?;

    let Some(row) = row else {
        // Spend comparable work to reduce account enumeration through timing.
        let _ = hash_password(body.password).await;
        return Err(ApiError::Unauthorized(
            "Email or password is incorrect.".into(),
        ));
    };
    let stored_hash: String = row.get("password_hash");
    if !verify_password(body.password, stored_hash).await? {
        return Err(ApiError::Unauthorized(
            "Email or password is incorrect.".into(),
        ));
    }
    state.limiter.clear(&attempts);
    state.limiter.clear(&all_attempts);
    let user_id: Uuid = row.get("id");
    let display_name: String = row.get("display_name");
    let email: String = row.get("email");

    let memberships = load_memberships(&state, user_id).await?;
    if memberships.is_empty() {
        return Err(ApiError::Forbidden("This account has no workspace.".into()));
    }
    let active = memberships[0].clone();
    let session =
        create_session(&state.pool, user_id, None, state.config.session_ttl_hours).await?;
    let ctx = AuthContext {
        user: auth::AuthUser {
            id: user_id,
            email,
            display_name,
        },
        memberships,
        workspace: Some(active.clone()),
        session_token: Some(session.value.clone()),
    };
    let mut response = Json(me_response(&ctx)).into_response();
    set_session_cookies(&state, &mut response, &session, active.workspace_id)?;
    Ok(response)
}

pub async fn load_memberships(
    state: &AppState,
    user_id: Uuid,
) -> Result<Vec<Membership>, ApiError> {
    let rows = sqlx::query(
        "SELECT w.id, w.name, w.is_demo, m.role
         FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.user_id = $1 ORDER BY m.created_at ASC",
    )
    .bind(user_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| {
            let role: String = r.get("role");
            Some(Membership {
                workspace_id: r.get("id"),
                workspace_name: r.get("name"),
                role: WorkspaceRole::parse(&role).ok()?,
                is_demo: r.get("is_demo"),
            })
        })
        .collect())
}

/// Works without a valid session too: someone whose session has expired still
/// needs the old cookies gone.
async fn logout(
    State(state): State<Arc<AppState>>,
    ctx: Result<AuthContext, ApiError>,
) -> ApiResult<Response> {
    match ctx {
        Ok(ctx) => {
            if let Some(token) = &ctx.session_token {
                auth::revoke_session(&state.pool, token).await?;
            }
        }
        Err(ApiError::Unauthorized(_)) => {}
        Err(err) => return Err(err),
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    for cookie in [
        clear_session_cookie_header(&state.config),
        clear_workspace_cookie_header(&state.config),
    ] {
        if let Ok(value) = HeaderValue::from_str(&cookie) {
            response.headers_mut().append(header::SET_COOKIE, value);
        }
    }
    Ok(response)
}

async fn me(State(_state): State<Arc<AppState>>, ctx: AuthContext) -> ApiResult<Json<MeResponse>> {
    Ok(Json(me_response(&ctx)))
}

#[derive(Deserialize)]
pub struct ActiveWorkspaceRequest {
    pub workspace_id: Uuid,
}

async fn set_active_workspace(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Json(body): Json<ActiveWorkspaceRequest>,
) -> ApiResult<Response> {
    if !ctx
        .memberships
        .iter()
        .any(|m| m.workspace_id == body.workspace_id)
    {
        return Err(ApiError::Forbidden(
            "You do not have access to that workspace.".into(),
        ));
    }
    let mut response = Json(json!({"workspace_id": body.workspace_id})).into_response();
    let cookie = workspace_cookie_header(&state.config, body.workspace_id);
    response.headers_mut().append(
        header::SET_COOKIE,
        HeaderValue::from_str(&cookie)
            .map_err(|_| ApiError::Internal(anyhow::anyhow!("cookie")))?,
    );
    Ok(response)
}

#[derive(Deserialize)]
pub struct ForgotPasswordRequest {
    pub email: String,
}

async fn forgot_password(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<ForgotPasswordRequest>,
) -> ApiResult<Response> {
    enforce(
        &state.limiter,
        &format!("forgot-ip:{}", client_key(&state.config, addr, &headers)),
        20,
        3600,
    )?;
    enforce(
        &state.limiter,
        &format!("forgot-email:{}", body.email.trim().to_lowercase()),
        4,
        3600,
    )?;
    let email = body.email.trim().to_lowercase();
    let reset = create_password_reset(&state.pool, &email).await?;
    let mut body_json = json!({
        "message": if state.config.smtp.is_some() {
            "If an account exists for that email, a reset link is on its way."
        } else {
            "If an account exists for that email, a reset link has been created."
        },
        "email_sent": state.config.smtp.is_some(),
    });
    if let (Some(reset), Some(smtp)) = (&reset, state.config.smtp.clone()) {
        let link = format!(
            "{}/reset-password?token={}",
            state.config.public_origin, reset.token
        );
        // In the background: waiting for it would tell a stranger that the
        // account exists.
        tokio::spawn(async move {
            let text = format!(
                "Someone asked to reset the DocuNexa password for this email address.\n\n\
                 Choose a new password here:\n{link}\n\n\
                 The link works once, for 30 minutes. If it was not you, ignore this \
                 email; your password stays the same.\n"
            );
            if let Err(err) = mail::send(&smtp, &email, "Reset your DocuNexa password", text).await
            {
                tracing::error!(error = %err, "could not send a password reset email");
            }
        });
    }
    if let (Some(reset), true) = (reset, state.config.dev_expose_reset_token) {
        tracing::info!("development password reset token created");
        body_json["dev_reset_token"] = json!(reset.token);
        body_json["dev_reset_path"] = json!(format!("/reset-password?token={}", reset.token));
    }
    Ok((StatusCode::ACCEPTED, Json(body_json)).into_response())
}

#[derive(Deserialize)]
pub struct ResetPasswordRequest {
    pub token: String,
    pub new_password: String,
}

async fn reset_password(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<ResetPasswordRequest>,
) -> ApiResult<Response> {
    enforce(
        &state.limiter,
        &format!("reset-ip:{}", client_key(&state.config, addr, &headers)),
        30,
        3600,
    )?;
    let errors = auth::validate_password(&body.new_password);
    if !errors.is_empty() {
        return Err(ApiError::Validation(errors));
    }
    let ok = consume_password_reset(&state.pool, &body.token, &body.new_password).await?;
    if !ok {
        return Err(ApiError::BadRequest(
            "This reset link is invalid or has expired.".into(),
        ));
    }
    Ok(
        Json(json!({"message": "Password updated. Sign in with your new password."}))
            .into_response(),
    )
}

#[derive(Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

async fn change_password(
    State(state): State<Arc<AppState>>,
    ctx: AuthContext,
    Json(body): Json<ChangePasswordRequest>,
) -> ApiResult<Response> {
    enforce(
        &state.limiter,
        &format!("change-password:{}", ctx.user.id),
        10,
        3600,
    )?;
    let row = sqlx::query("SELECT password_hash FROM users WHERE id = $1")
        .bind(ctx.user.id)
        .fetch_one(&state.pool)
        .await?;
    let hash: String = row.get("password_hash");
    if !verify_password(body.current_password, hash).await? {
        return Err(ApiError::Validation(vec![FieldError::new(
            "current_password",
            "Current password is incorrect.",
        )]));
    }
    let mut errors = auth::validate_password(&body.new_password);
    if !errors.is_empty() {
        for error in &mut errors {
            error.field = "new_password".into();
        }
        return Err(ApiError::Validation(errors));
    }
    let new_hash = hash_password(body.new_password).await?;
    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2")
        .bind(new_hash)
        .bind(ctx.user.id)
        .execute(&mut *tx)
        .await?;
    // A reset link sent earlier must not undo this change.
    sqlx::query(
        "UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL",
    )
    .bind(ctx.user.id)
    .execute(&mut *tx)
    .await?;
    auth::revoke_all_sessions(&mut *tx, ctx.user.id).await?;
    tx.commit().await?;
    let session = create_session(
        &state.pool,
        ctx.user.id,
        None,
        state.config.session_ttl_hours,
    )
    .await?;
    let workspace_id = ctx.workspace.as_ref().map(|w| w.workspace_id);
    let mut response = Json(json!({"message": "Password updated."})).into_response();
    let cookie = session_cookie_header(&state.config, &session);
    response.headers_mut().append(
        header::SET_COOKIE,
        HeaderValue::from_str(&cookie)
            .map_err(|_| ApiError::Internal(anyhow::anyhow!("cookie")))?,
    );
    if let Some(ws) = workspace_id {
        response.headers_mut().append(
            header::SET_COOKIE,
            HeaderValue::from_str(&workspace_cookie_header(&state.config, ws))
                .map_err(|_| ApiError::Internal(anyhow::anyhow!("cookie")))?,
        );
    }
    Ok(response)
}

async fn start_demo(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    if !state.config.demo_enabled {
        return Err(ApiError::NotFound(
            "The demo is not enabled on this deployment.".into(),
        ));
    }
    enforce(
        &state.limiter,
        &format!("demo-ip:{}", client_key(&state.config, addr, &headers)),
        10,
        3600,
    )?;
    enforce(&state.limiter, "demo-global", 200, 3600)?;

    let mut random = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut random);
    let suffix = hex::encode(random);
    let email = format!("demo-{suffix}@demo.docunexa.local");
    let display_name = "Demo visitor".to_string();
    let password_hash = hash_password(format!("demo-{suffix}-not-for-login")).await?;
    let user_id = Uuid::new_v4();
    sqlx::query("INSERT INTO users (id, email, password_hash, display_name) VALUES ($1,$2,$3,$4)")
        .bind(user_id)
        .bind(&email)
        .bind(&password_hash)
        .bind(&display_name)
        .execute(&state.pool)
        .await?;

    let workspace_id = seed::create_demo_workspace(&state, user_id, "Harbor & Pine Studio (demo)")
        .await
        .map_err(ApiError::internal)?;

    let session = create_session(&state.pool, user_id, None, 24).await?;
    let memberships = load_memberships(&state, user_id).await?;
    let ctx = AuthContext {
        user: auth::AuthUser {
            id: user_id,
            email,
            display_name,
        },
        memberships: memberships.clone(),
        workspace: memberships.first().cloned(),
        session_token: Some(session.value.clone()),
    };
    let mut response = (StatusCode::CREATED, Json(me_response(&ctx))).into_response();
    set_session_cookies(&state, &mut response, &session, workspace_id)?;
    Ok(response)
}

fn set_session_cookies(
    state: &AppState,
    response: &mut Response,
    session: &SessionCookie,
    workspace_id: Uuid,
) -> ApiResult<()> {
    for cookie in [
        session_cookie_header(&state.config, session),
        workspace_cookie_header(&state.config, workspace_id),
    ] {
        response.headers_mut().append(
            header::SET_COOKIE,
            HeaderValue::from_str(&cookie)
                .map_err(|_| ApiError::Internal(anyhow::anyhow!("invalid cookie header")))?,
        );
    }
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(())
}

/// Names the visitor for rate limiting. Behind the website every connection
/// comes from the same proxy, so the address it reports is used, but only when
/// the request proves it came through the website.
pub fn client_key(config: &Config, addr: SocketAddr, headers: &HeaderMap) -> String {
    let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    let trusted = match (&config.proxy_secret, header("x-docunexa-proxy-secret")) {
        (Some(expected), Some(given)) => {
            Sha256::digest(expected.as_bytes()) == Sha256::digest(given.as_bytes())
        }
        _ => false,
    };
    let ip = trusted
        .then(|| {
            header("x-docunexa-client-ip")?
                .trim()
                .parse::<IpAddr>()
                .ok()
        })
        .flatten()
        .unwrap_or_else(|| addr.ip());
    match ip.to_canonical() {
        IpAddr::V4(v4) => v4.to_string(),
        // One subscriber usually controls a whole /64.
        IpAddr::V6(v6) => {
            let s = v6.segments();
            format!("{:x}:{:x}:{:x}:{:x}::/64", s[0], s[1], s[2], s[3])
        }
    }
}

pub fn enforce(limiter: &RateLimiter, key: &str, limit: u32, window_seconds: u64) -> ApiResult<()> {
    let decision = limiter.check(key, limit, std::time::Duration::from_secs(window_seconds));
    if !decision.allowed {
        crate::metrics::RATE_LIMITED.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        return Err(ApiError::RateLimited {
            retry_after: decision.retry_after_seconds,
            message: "Too many requests. Try again shortly.".into(),
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn visitor_address_is_only_believed_with_the_proxy_secret() {
        let secret = "s".repeat(32);
        let mut config = crate::config::tests::test_config();
        let peer: SocketAddr = "10.0.0.1:5000".parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("x-docunexa-client-ip", "203.0.113.7".parse().unwrap());
        headers.insert("x-docunexa-proxy-secret", secret.parse().unwrap());
        // Without a configured secret nothing is trusted.
        assert_eq!(client_key(&config, peer, &headers), "10.0.0.1");
        config.proxy_secret = Some(secret);
        assert_eq!(client_key(&config, peer, &headers), "203.0.113.7");
        headers.insert("x-docunexa-client-ip", "2001:db8:1:2:3::9".parse().unwrap());
        assert_eq!(client_key(&config, peer, &headers), "2001:db8:1:2::/64");
        headers.insert("x-docunexa-client-ip", "nonsense".parse().unwrap());
        assert_eq!(client_key(&config, peer, &headers), "10.0.0.1");
        headers.insert("x-docunexa-client-ip", "203.0.113.7".parse().unwrap());
        headers.insert("x-docunexa-proxy-secret", "wrong".parse().unwrap());
        assert_eq!(client_key(&config, peer, &headers), "10.0.0.1");
    }
}
