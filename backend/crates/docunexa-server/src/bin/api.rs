use docunexa_server::{config::Config, db, init_tracing, json_logs, serve, state};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    init_tracing(json_logs());
    let config = Config::from_env()?;
    tracing::info!(environment = ?config.env, "starting DocuNexa API");
    let pool = db::connect(&config).await?;
    db::migrate(&pool).await?;
    let state = state::build_state(config).await?;
    serve(state).await
}
