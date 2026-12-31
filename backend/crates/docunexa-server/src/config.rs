use std::env;
use std::path::PathBuf;

use anyhow::{Context, Result, bail};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppEnv {
    Development,
    Test,
    Production,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProviderMode {
    /// Use a configured AI provider if credentials exist, otherwise the
    /// deterministic rule-based provider.
    Auto,
    /// Always use the deterministic rule-based provider.
    Deterministic,
    /// Require the OpenAI-compatible provider.
    OpenAi,
}

/// Supabase Storage connection. No Debug impl, because it holds a secret.
#[derive(Clone)]
pub struct SupabaseStorageConfig {
    pub url: String,
    pub secret_key: String,
    pub bucket: String,
}

/// Asked when the main AI model is overloaded, rate limited or too slow.
#[derive(Clone)]
pub struct BackupModelConfig {
    pub base_url: String,
    pub model: String,
    pub api_key: String,
}

/// Where email is sent through. No Debug impl, because it holds a password.
#[derive(Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub login: Option<(String, String)>,
    pub from: String,
}

/// Your own model, run in the background to compare it with the live extractor.
#[derive(Clone)]
pub struct ShadowModelConfig {
    pub base_url: String,
    pub model: String,
    pub api_key: String,
}

#[derive(Clone)]
pub struct Config {
    pub env: AppEnv,
    pub bind: String,
    pub database_url: String,
    pub db_max_connections: u32,
    pub public_origin: String,
    pub extra_origins: Vec<String>,
    pub storage_root: PathBuf,
    pub storage_backend: String,
    pub vercel_blob_token: Option<String>,
    pub supabase_storage: Option<SupabaseStorageConfig>,
    pub signing_secret: Vec<u8>,
    pub session_ttl_hours: i64,
    pub cookie_secure: bool,
    pub max_upload_bytes: usize,
    pub max_files_per_upload: usize,
    pub provider_mode: ProviderMode,
    pub openai_api_key: Option<String>,
    pub openai_base_url: String,
    pub openai_model: String,
    pub backup_model: Option<BackupModelConfig>,
    pub shadow_model: Option<ShadowModelConfig>,
    /// Without it no email is sent.
    pub smtp: Option<SmtpConfig>,
    /// Told when the AI keeps failing.
    pub alert_email: Option<String>,
    pub ocr_timeout_seconds: u64,
    /// Tesseract language codes joined with "+", e.g. "eng+hin".
    pub ocr_languages: String,
    pub ocr_max_pages: usize,
    pub ai_max_chars: usize,
    pub ai_timeout_seconds: u64,
    pub worker_concurrency: usize,
    pub worker_id: String,
    pub demo_enabled: bool,
    pub dev_expose_reset_token: bool,
    pub metrics_token: Option<String>,
    /// Shared with the website. Requests carrying it may state the visitor's
    /// address, which rate limits then use instead of the connection's.
    pub proxy_secret: Option<String>,
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("env", &self.env)
            .field("bind", &self.bind)
            .field("public_origin", &self.public_origin)
            .field("storage_root", &self.storage_root)
            .field("provider_mode", &self.provider_mode)
            .field("openai_model", &self.openai_model)
            .field("worker_concurrency", &self.worker_concurrency)
            .field("demo_enabled", &self.demo_enabled)
            // Secrets and database credentials are intentionally omitted.
            .finish_non_exhaustive()
    }
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let env = match env::var("DOCUNEXA_ENV").unwrap_or_default().trim() {
            "production" | "prod" => AppEnv::Production,
            "test" => AppEnv::Test,
            "" | "development" | "dev" => AppEnv::Development,
            // A typo must not quietly switch production safeguards off.
            other => {
                bail!("DOCUNEXA_ENV must be development, test or production (got {other})")
            }
        };
        let database_url =
            env::var("DATABASE_URL").context("DATABASE_URL must be set (see .env.example)")?;
        let public_origin = env::var("DOCUNEXA_PUBLIC_ORIGIN")
            .unwrap_or_else(|_| "http://localhost:3000".into())
            .trim_end_matches('/')
            .to_string();
        if !public_origin.starts_with("http://") && !public_origin.starts_with("https://") {
            bail!("DOCUNEXA_PUBLIC_ORIGIN must be an absolute http(s) URL");
        }
        let extra_origins = env::var("DOCUNEXA_EXTRA_ORIGINS")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.trim_end_matches('/').to_string())
            .collect();

        let signing_secret = match env::var("DOCUNEXA_SIGNING_SECRET") {
            Ok(secret) if env == AppEnv::Production && secret.starts_with("replace-with") => {
                bail!("DOCUNEXA_SIGNING_SECRET is still the example value")
            }
            Ok(secret) if secret.len() >= 32 => secret.into_bytes(),
            Ok(_) => bail!("DOCUNEXA_SIGNING_SECRET must be at least 32 characters"),
            Err(_) if env == AppEnv::Production => {
                bail!("DOCUNEXA_SIGNING_SECRET is required in production")
            }
            Err(_) => {
                tracing::warn!(
                    "DOCUNEXA_SIGNING_SECRET not set; using an ephemeral development secret"
                );
                dev_secret()
            }
        };

        let provider_mode = match env::var("DOCUNEXA_PROVIDER")
            .unwrap_or_else(|_| "auto".into())
            .as_str()
        {
            "deterministic" | "demo" => ProviderMode::Deterministic,
            "openai" => ProviderMode::OpenAi,
            "auto" => ProviderMode::Auto,
            other => {
                bail!("DOCUNEXA_PROVIDER must be auto, deterministic, or openai (got {other})")
            }
        };
        let openai_base_url =
            non_blank("OPENAI_BASE_URL").unwrap_or_else(|| "https://api.openai.com/v1".into());
        let openai_api_key = env::var("OPENAI_API_KEY")
            .ok()
            .filter(|v| !v.trim().is_empty());
        if provider_mode == ProviderMode::OpenAi && openai_api_key.is_none() {
            bail!("DOCUNEXA_PROVIDER=openai requires OPENAI_API_KEY");
        }

        let max_upload_mb: usize = env::var("DOCUNEXA_MAX_UPLOAD_MB")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(15);
        if !(1..=50).contains(&max_upload_mb) {
            bail!("DOCUNEXA_MAX_UPLOAD_MB must be between 1 and 50");
        }

        let cookie_secure = env::var("DOCUNEXA_COOKIE_SECURE")
            .map(|v| v == "true" || v == "1")
            .unwrap_or(env == AppEnv::Production);
        if env == AppEnv::Production && !cookie_secure {
            bail!("Secure cookies are required in production");
        }

        let storage_root = PathBuf::from(
            env::var("DOCUNEXA_STORAGE_ROOT").unwrap_or_else(|_| "./data/documents".into()),
        );
        let storage_backend =
            env::var("DOCUNEXA_STORAGE_BACKEND").unwrap_or_else(|_| "local".into());
        if !["local", "vercel-blob", "supabase"].contains(&storage_backend.as_str()) {
            bail!("DOCUNEXA_STORAGE_BACKEND must be local, vercel-blob or supabase");
        }
        let vercel_blob_token = env::var("BLOB_READ_WRITE_TOKEN")
            .ok()
            .filter(|v| !v.trim().is_empty());
        if storage_backend == "vercel-blob" && vercel_blob_token.is_none() {
            bail!("BLOB_READ_WRITE_TOKEN is required when DOCUNEXA_STORAGE_BACKEND=vercel-blob");
        }
        let supabase_storage = if storage_backend == "supabase" {
            Some(supabase_storage_config(
                env::var("SUPABASE_URL").ok(),
                env::var("SUPABASE_SECRET_KEY").ok(),
                env::var("SUPABASE_STORAGE_BUCKET").ok(),
                env == AppEnv::Production,
            )?)
        } else {
            None
        };

        let ocr_languages = env::var("DOCUNEXA_OCR_LANGUAGES").unwrap_or_else(|_| "eng".into());
        if ocr_languages.is_empty()
            || !ocr_languages
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '+')
        {
            bail!("DOCUNEXA_OCR_LANGUAGES must be tesseract codes such as eng or eng+hin");
        }

        Ok(Self {
            env: env.clone(),
            bind: env::var("DOCUNEXA_BIND").unwrap_or_else(|_| "127.0.0.1:8080".into()),
            database_url,
            db_max_connections: env::var("DOCUNEXA_DB_MAX_CONNECTIONS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(10)
                .clamp(1, 50),
            public_origin,
            extra_origins,
            storage_root,
            storage_backend,
            vercel_blob_token,
            supabase_storage,
            signing_secret,
            session_ttl_hours: env::var("DOCUNEXA_SESSION_TTL_HOURS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(720)
                .clamp(1, 8760),
            cookie_secure,
            max_upload_bytes: max_upload_mb * 1024 * 1024,
            max_files_per_upload: env::var("DOCUNEXA_MAX_FILES_PER_UPLOAD")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(10)
                .clamp(1, 20),
            provider_mode,
            smtp: smtp_config(
                non_blank("SMTP_HOST"),
                non_blank("SMTP_PORT"),
                non_blank("SMTP_USERNAME"),
                non_blank("SMTP_PASSWORD"),
                non_blank("MAIL_FROM"),
            )?,
            alert_email: non_blank("DOCUNEXA_ALERT_EMAIL"),
            backup_model: backup_model_config(
                non_blank("OPENAI_BACKUP_BASE_URL"),
                non_blank("OPENAI_BACKUP_MODEL"),
                non_blank("OPENAI_BACKUP_API_KEY"),
                &openai_base_url,
                openai_api_key.as_deref(),
            )?,
            openai_api_key,
            openai_base_url,
            openai_model: non_blank("OPENAI_MODEL").unwrap_or_else(|| "gpt-4o-mini".into()),
            shadow_model: shadow_model_config(
                env::var("SHADOW_MODEL_BASE_URL").ok(),
                env::var("SHADOW_MODEL_NAME").ok(),
                env::var("SHADOW_MODEL_API_KEY").ok(),
            )?,
            ocr_timeout_seconds: env::var("DOCUNEXA_OCR_TIMEOUT_SECONDS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(90),
            ocr_languages,
            ocr_max_pages: env::var("DOCUNEXA_OCR_MAX_PAGES")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(50)
                .clamp(1, 500),
            ai_max_chars: env::var("DOCUNEXA_AI_MAX_CHARS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(200_000)
                .clamp(1_000, 4_000_000),
            ai_timeout_seconds: env::var("DOCUNEXA_AI_TIMEOUT_SECONDS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(180)
                // Two models may each take this long after OCR, and the job
                // must still end inside its 30-minute lease.
                .clamp(5, 360),
            worker_concurrency: env::var("DOCUNEXA_WORKER_CONCURRENCY")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(2)
                .clamp(1, 16),
            worker_id: env::var("DOCUNEXA_WORKER_ID")
                .unwrap_or_else(|_| format!("worker-{}", uuid::Uuid::new_v4().simple())),
            demo_enabled: env::var("DOCUNEXA_DEMO_ENABLED")
                .map(|v| v != "false" && v != "0")
                .unwrap_or(true),
            dev_expose_reset_token: env != AppEnv::Production
                && env::var("DOCUNEXA_DEV_EXPOSE_RESET_TOKEN")
                    .map(|v| v == "true" || v == "1")
                    .unwrap_or(true),
            metrics_token: env::var("DOCUNEXA_METRICS_TOKEN")
                .ok()
                .filter(|v| !v.is_empty()),
            proxy_secret: match env::var("DOCUNEXA_PROXY_SECRET") {
                Ok(v) if v.is_empty() => None,
                Ok(v) if v.len() < 32 => {
                    bail!("DOCUNEXA_PROXY_SECRET must be at least 32 characters")
                }
                Ok(v) => Some(v),
                Err(_) => None,
            },
        })
    }

    pub fn is_production(&self) -> bool {
        self.env == AppEnv::Production
    }

    pub fn origin_allowed(&self, origin: &str) -> bool {
        let normalized = origin.trim_end_matches('/');
        normalized == self.public_origin || self.extra_origins.iter().any(|o| o == normalized)
    }

    /// The deterministic provider is used when no AI credentials are available.
    pub fn effective_ai_enabled(&self) -> bool {
        match self.provider_mode {
            ProviderMode::OpenAi => true,
            ProviderMode::Deterministic => false,
            ProviderMode::Auto => self.openai_api_key.is_some(),
        }
    }
}

/// A variable that is set but empty counts as absent.
fn non_blank(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn smtp_config(
    host: Option<String>,
    port: Option<String>,
    username: Option<String>,
    password: Option<String>,
    from: Option<String>,
) -> Result<Option<SmtpConfig>> {
    let Some(host) = host else {
        return Ok(None);
    };
    let from = from.context("SMTP_HOST needs MAIL_FROM, the address email is sent from")?;
    if from.parse::<lettre::message::Mailbox>().is_err() {
        bail!("MAIL_FROM must look like name@example.com or DocuNexa <name@example.com>");
    }
    let port = match port {
        Some(port) => port.parse().context("SMTP_PORT must be a port number")?,
        None => 465,
    };
    let login = match (username, password) {
        (Some(username), Some(password)) => Some((username, password)),
        (None, None) => None,
        _ => bail!("Set both SMTP_USERNAME and SMTP_PASSWORD"),
    };
    Ok(Some(SmtpConfig {
        host,
        port,
        login,
        from,
    }))
}

/// Without its own address the backup is another model at the main provider and
/// uses the same key. That key is never sent to a different provider.
fn backup_model_config(
    base_url: Option<String>,
    model: Option<String>,
    api_key: Option<String>,
    main_base_url: &str,
    main_api_key: Option<&str>,
) -> Result<Option<BackupModelConfig>> {
    let Some(model) = model else {
        if base_url.is_some() || api_key.is_some() {
            bail!("OPENAI_BACKUP_BASE_URL and OPENAI_BACKUP_API_KEY need OPENAI_BACKUP_MODEL");
        }
        return Ok(None);
    };
    let same_provider = base_url
        .as_deref()
        .is_none_or(|url| url.trim_end_matches('/') == main_base_url.trim_end_matches('/'));
    let base_url = base_url.unwrap_or_else(|| main_base_url.to_string());
    if !base_url.starts_with("http://") && !base_url.starts_with("https://") {
        bail!("OPENAI_BACKUP_BASE_URL must be an absolute http(s) URL");
    }
    let api_key = match (api_key, main_api_key) {
        (Some(key), _) => key,
        (None, Some(key)) if same_provider => key.to_string(),
        // Without any AI key the main provider is off, and so is its backup.
        (None, None) if same_provider => return Ok(None),
        _ => bail!("OPENAI_BACKUP_API_KEY is required when the backup is another provider"),
    };
    Ok(Some(BackupModelConfig {
        base_url,
        model,
        api_key,
    }))
}

fn shadow_model_config(
    base_url: Option<String>,
    model: Option<String>,
    api_key: Option<String>,
) -> Result<Option<ShadowModelConfig>> {
    let present = |value: Option<String>| {
        value
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
    };
    match (present(base_url), present(model)) {
        (None, None) => Ok(None),
        (Some(base_url), Some(model)) => {
            if !base_url.starts_with("http://") && !base_url.starts_with("https://") {
                bail!("SHADOW_MODEL_BASE_URL must be an absolute http(s) URL");
            }
            Ok(Some(ShadowModelConfig {
                base_url,
                model,
                // vLLM accepts any key unless it was started with one.
                api_key: present(api_key).unwrap_or_else(|| "unused".into()),
            }))
        }
        _ => bail!("set both SHADOW_MODEL_BASE_URL and SHADOW_MODEL_NAME, or neither"),
    }
}

fn supabase_storage_config(
    url: Option<String>,
    secret_key: Option<String>,
    bucket: Option<String>,
    production: bool,
) -> Result<SupabaseStorageConfig> {
    let present = |value: Option<String>| {
        value
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
    };
    let url = present(url)
        .context("SUPABASE_URL is required when DOCUNEXA_STORAGE_BACKEND=supabase")?
        .trim_end_matches('/')
        .to_string();
    let parsed = reqwest::Url::parse(&url).context("SUPABASE_URL must be an absolute URL")?;
    // Plain http is only for a local Supabase stack.
    if parsed.scheme() != "https" && (production || parsed.scheme() != "http") {
        bail!("SUPABASE_URL must use https");
    }
    let secret_key = present(secret_key)
        .context("SUPABASE_SECRET_KEY is required when DOCUNEXA_STORAGE_BACKEND=supabase")?;
    if secret_key.starts_with("sb_publishable_") {
        bail!("SUPABASE_SECRET_KEY must be a secret key, not a publishable key");
    }
    let bucket = present(bucket).unwrap_or_else(|| "documents".into());
    if !bucket
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        bail!("SUPABASE_STORAGE_BUCKET may only contain letters, digits, '-' and '_'");
    }
    Ok(SupabaseStorageConfig {
        url,
        secret_key,
        bucket,
    })
}

fn dev_secret() -> Vec<u8> {
    b"docunexa-development-only-signing-secret-change-me".to_vec()
}

#[cfg(test)]
pub mod tests {
    use super::*;

    #[test]
    fn supabase_storage_settings_are_validated() {
        let build = |url: &str, key: &str, bucket: Option<&str>, production| {
            supabase_storage_config(
                Some(url.into()),
                Some(key.into()),
                bucket.map(Into::into),
                production,
            )
        };
        let ok = build("https://ref.supabase.co/", "sb_secret_x", None, true).unwrap();
        assert_eq!(ok.url, "https://ref.supabase.co");
        assert_eq!(ok.bucket, "documents");
        assert!(build("http://127.0.0.1:54321", "sb_secret_x", None, false).is_ok());
        assert!(build("http://ref.supabase.co", "sb_secret_x", None, true).is_err());
        assert!(build("ref.supabase.co", "sb_secret_x", None, true).is_err());
        assert!(build("https://ref.supabase.co", " ", None, true).is_err());
        assert!(build("https://ref.supabase.co", "sb_publishable_x", None, true).is_err());
        assert!(build("https://ref.supabase.co", "sb_secret_x", Some("a/b"), true).is_err());
    }

    #[test]
    fn backup_model_never_sends_the_main_key_to_another_provider() {
        let build = |url: Option<&str>, model: Option<&str>, key: Option<&str>| {
            backup_model_config(
                url.map(Into::into),
                model.map(Into::into),
                key.map(Into::into),
                "https://main.example/v1",
                Some("main-key"),
            )
        };
        assert!(build(None, None, None).unwrap().is_none());
        let same = build(None, Some("small"), None).unwrap().unwrap();
        assert_eq!(same.base_url, "https://main.example/v1");
        assert_eq!(same.api_key, "main-key");
        assert!(build(Some("https://other.example/v1"), Some("m"), None).is_err());
        let other = build(Some("https://other.example/v1"), Some("m"), Some("k"));
        assert_eq!(other.unwrap().unwrap().api_key, "k");
        assert!(build(Some("https://other.example/v1"), None, Some("k")).is_err());
        assert!(build(Some("other.example"), Some("m"), Some("k")).is_err());
    }

    #[test]
    fn shadow_model_needs_both_url_and_name() {
        let build = |url: Option<&str>, name: Option<&str>| {
            shadow_model_config(url.map(Into::into), name.map(Into::into), None)
        };
        assert!(build(None, None).unwrap().is_none());
        assert!(build(Some(""), Some(" ")).unwrap().is_none());
        assert!(
            build(Some("http://gpu:8000/v1"), Some("m"))
                .unwrap()
                .is_some()
        );
        assert!(build(Some("http://gpu:8000/v1"), None).is_err());
        assert!(build(None, Some("m")).is_err());
        assert!(build(Some("gpu:8000"), Some("m")).is_err());
    }

    #[test]
    fn email_needs_a_host_a_sender_and_a_full_login() {
        let build =
            |host: Option<&str>, port: Option<&str>, password: Option<&str>, from: Option<&str>| {
                smtp_config(
                    host.map(str::to_string),
                    port.map(str::to_string),
                    Some("user".into()),
                    password.map(str::to_string),
                    from.map(str::to_string),
                )
            };
        assert!(build(None, None, None, None).unwrap().is_none());
        let smtp = build(
            Some("smtp.example.com"),
            None,
            Some("p"),
            Some("DocuNexa <a@example.com>"),
        )
        .unwrap()
        .unwrap();
        assert_eq!(smtp.port, 465);
        assert!(build(Some("smtp.example.com"), None, Some("p"), None).is_err());
        assert!(build(Some("smtp.example.com"), None, Some("p"), Some("nobody")).is_err());
        assert!(build(Some("smtp.example.com"), None, None, Some("a@example.com")).is_err());
        assert!(
            build(
                Some("smtp.example.com"),
                Some("x"),
                Some("p"),
                Some("a@example.com")
            )
            .is_err()
        );
    }

    #[test]
    fn csrf_origin_matching() {
        let mut config = test_config();
        config.extra_origins = vec!["https://staging.example.com".into()];
        assert!(config.origin_allowed("http://localhost:3000/"));
        assert!(config.origin_allowed("https://staging.example.com"));
        assert!(!config.origin_allowed("https://evil.example.com"));
    }

    pub fn test_config() -> Config {
        Config {
            env: AppEnv::Test,
            bind: "127.0.0.1:0".into(),
            database_url: "postgres://localhost/docunexa_test".into(),
            db_max_connections: 5,
            public_origin: "http://localhost:3000".into(),
            extra_origins: vec![],
            storage_root: std::env::temp_dir().join("docunexa-test"),
            storage_backend: "local".into(),
            vercel_blob_token: None,
            supabase_storage: None,
            signing_secret: b"test-secret-with-at-least-32-characters".to_vec(),
            session_ttl_hours: 1,
            cookie_secure: false,
            max_upload_bytes: 1024 * 1024,
            max_files_per_upload: 10,
            provider_mode: ProviderMode::Deterministic,
            openai_api_key: None,
            openai_base_url: "https://api.openai.com/v1".into(),
            openai_model: "test".into(),
            backup_model: None,
            shadow_model: None,
            smtp: None,
            alert_email: None,
            ocr_timeout_seconds: 10,
            ocr_languages: "eng".into(),
            ocr_max_pages: 50,
            ai_max_chars: 200_000,
            ai_timeout_seconds: 10,
            worker_concurrency: 1,
            worker_id: "test-worker".into(),
            demo_enabled: true,
            dev_expose_reset_token: true,
            metrics_token: None,
            proxy_secret: None,
        }
    }
}
