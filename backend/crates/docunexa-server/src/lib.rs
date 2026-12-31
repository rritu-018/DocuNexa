//! DocuNexa API and worker implementation.

pub mod auth;
pub mod config;
pub mod db;
pub mod error;
pub mod filetype;
pub mod legacy;
pub mod metrics;
pub mod middleware;
pub mod providers;
pub mod rate_limit;
pub mod render;
pub mod routes;
pub mod services;
pub mod state;
pub mod storage;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderName, HeaderValue, Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::json;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::timeout::TimeoutLayer;

use crate::error::ApiResult;
use crate::state::AppState;

/// Everything except a file upload. Room for one corrected table.
const MAX_JSON_BYTES: usize = 4 * 1024 * 1024;

pub fn app(state: Arc<AppState>) -> Router {
    let mut origins: Vec<HeaderValue> = Vec::new();
    if let Ok(value) = HeaderValue::from_str(&state.config.public_origin) {
        origins.push(value);
    }
    for origin in &state.config.extra_origins {
        if let Ok(value) = HeaderValue::from_str(origin) {
            origins.push(value);
        }
    }
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::CONTENT_TYPE,
            header::AUTHORIZATION,
            HeaderName::from_static("x-workspace-id"),
            HeaderName::from_static("x-request-id"),
        ])
        .max_age(Duration::from_secs(600));

    Router::new()
        .route("/health", get(health))
        .route("/health/ready", get(readiness))
        .route("/metrics", get(metrics_endpoint))
        .nest("/api/v1", routes::api_router(&state.config))
        .layer(DefaultBodyLimit::max(MAX_JSON_BYTES))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            // Long enough to send a full batch over a slow connection.
            Duration::from_secs(180),
        ))
        .layer(cors)
        .layer(CompressionLayer::new())
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            middleware::csrf_guard,
        ))
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            middleware::security_headers,
        ))
        .layer(axum::middleware::from_fn(middleware::request_context))
        .with_state(state)
}

async fn health(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(json!({
        "status": "ok",
        "service": "docunexa-api",
        "version": env!("CARGO_PKG_VERSION"),
        "uptime_seconds": (chrono::Utc::now() - state.started_at).num_seconds().max(0),
    }))
}

async fn readiness(State(state): State<Arc<AppState>>) -> Response {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();
    let storage_ok = match state.storage.check().await {
        Ok(()) => true,
        Err(err) => {
            tracing::warn!(error = ?err, "storage readiness check failed");
            false
        }
    };
    let ready = db_ok && storage_ok;
    let body = Json(json!({
        "status": if ready { "ready" } else { "degraded" },
        "checks": {
            "database": if db_ok { "ok" } else { "unavailable" },
            "storage": if storage_ok { "ok" } else { "unavailable" },
        }
    }));
    if ready {
        (StatusCode::OK, body).into_response()
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, body).into_response()
    }
}

async fn metrics_endpoint(
    State(state): State<Arc<AppState>>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Response> {
    if let Some(expected) = &state.config.metrics_token {
        let provided = headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "));
        // Comparing hashes takes the same time however much of a guess is right.
        if provided.map(auth::sha256_hex) != Some(auth::sha256_hex(expected)) {
            return Err(crate::error::ApiError::Unauthorized(
                "Metrics require a bearer token.".into(),
            ));
        }
    } else if state.config.is_production() {
        return Err(crate::error::ApiError::NotFound("Not found.".into()));
    }
    let snapshot = state::queue_snapshot(&state.pool).await;
    let pool = &state.pool;
    let text = metrics::render(
        snapshot.as_ref(),
        pool.size(),
        pool.num_idle(),
        state.config.db_max_connections,
    );
    Ok((
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            "text/plain; version=0.0.4; charset=utf-8",
        )],
        text,
    )
        .into_response())
}

pub async fn serve(state: Arc<AppState>) -> anyhow::Result<()> {
    let addr: SocketAddr = state
        .config
        .bind
        .parse()
        .map_err(|_| anyhow::anyhow!("invalid DOCUNEXA_BIND address"))?;
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| anyhow::anyhow!("could not bind {}: {e}", state.config.bind))?;
    tracing::info!(address = %addr, "DocuNexa API listening");
    axum::serve(
        listener,
        app(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    .map_err(|e| anyhow::anyhow!("server error: {e}"))?;
    Ok(())
}

pub async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("shutdown signal received");
}

/// Read before the settings, because loading those can already log. Production
/// writes JSON unless told otherwise.
pub fn json_logs() -> bool {
    match std::env::var("DOCUNEXA_LOG_FORMAT").as_deref() {
        Ok(format) if !format.trim().is_empty() => format.trim() == "json",
        _ => matches!(
            std::env::var("DOCUNEXA_ENV").as_deref(),
            Ok("production" | "prod")
        ),
    }
}

pub fn init_tracing(json: bool) {
    use tracing_subscriber::EnvFilter;
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,docunexa_server=info,sqlx=warn"));
    if json {
        tracing_subscriber::fmt()
            .with_env_filter(filter)
            .json()
            .with_current_span(true)
            .init();
    } else {
        tracing_subscriber::fmt()
            .with_env_filter(filter)
            .with_target(false)
            .compact()
            .init();
    }
}
