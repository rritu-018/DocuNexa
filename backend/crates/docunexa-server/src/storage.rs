use std::path::PathBuf;

use anyhow::{Context, Result, bail};
use async_trait::async_trait;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::config::{Config, SupabaseStorageConfig};
use crate::filetype;

#[async_trait]
pub trait Storage: Send + Sync {
    async fn put(&self, key: &str, mime_type: &str, bytes: &[u8]) -> Result<()>;
    async fn get(&self, key: &str) -> Result<Vec<u8>>;
    async fn delete(&self, key: &str) -> Result<()>;
    /// Confirms the backend is reachable and set up safely. Runs at startup and
    /// on every readiness request.
    async fn check(&self) -> Result<()>;
    fn backend_name(&self) -> &'static str;
}

/// Private local object store. The root is never exposed by the web server;
/// objects are addressed by random keys and served only through signed,
/// time-limited application routes.
pub struct LocalStorage {
    root: PathBuf,
}

/// Vercel Blob adapter. Objects are private; reads and deletes use the stored
/// blob URL while writes use the configured read/write token.
pub struct VercelBlobStorage {
    token: String,
    http: reqwest::Client,
}

impl VercelBlobStorage {
    pub fn new(token: String, http: reqwest::Client) -> Self {
        Self { token, http }
    }
    fn url_for(&self, key: &str) -> Result<String> {
        Ok(format!(
            "https://blob.vercel-storage.com/{}",
            encode_key(key)?
        ))
    }
}

/// Validates an object key and percent-encodes each path segment.
fn encode_key(key: &str) -> Result<String> {
    if key.is_empty()
        || key.len() > 160
        || key
            .split('/')
            .any(|c| c.is_empty() || c == "." || c == ".." || c.contains('\\'))
    {
        bail!("invalid storage key");
    }
    Ok(key
        .split('/')
        .map(|s| urlencoding::encode(s).to_string())
        .collect::<Vec<_>>()
        .join("/"))
}

/// Supabase Storage adapter for one private bucket. Only the API and worker
/// hold the secret key; browsers still use the application's signed file URLs.
pub struct SupabaseStorage {
    config: SupabaseStorageConfig,
    http: reqwest::Client,
}

#[derive(serde::Deserialize)]
struct SupabaseBucket {
    public: bool,
}

/// Supabase answers most failures with HTTP 400 and puts the real status in
/// the body as a string.
#[derive(serde::Deserialize)]
struct SupabaseError {
    #[serde(rename = "statusCode", default)]
    status_code: String,
    #[serde(default)]
    message: String,
}

impl SupabaseStorage {
    pub fn new(config: SupabaseStorageConfig, http: reqwest::Client) -> Self {
        Self { config, http }
    }

    fn object_url(&self, key: &str) -> Result<String> {
        Ok(format!(
            "{}/storage/v1/object/{}/{}",
            self.config.url,
            self.config.bucket,
            encode_key(key)?
        ))
    }

    fn request(&self, method: reqwest::Method, url: String) -> reqwest::RequestBuilder {
        let request = self
            .http
            .request(method, url)
            .header("apikey", &self.config.secret_key);
        if self.config.secret_key.starts_with("sb_secret_") {
            request
        } else {
            // A legacy service_role key is a JWT and is also sent as the bearer.
            request.bearer_auth(&self.config.secret_key)
        }
    }

    async fn failure(action: &str, response: reqwest::Response) -> (String, anyhow::Error) {
        let http_status = response.status().as_u16().to_string();
        let body = response.json::<SupabaseError>().await.ok();
        let (status, message) = match body {
            Some(e) if !e.status_code.is_empty() => (e.status_code, e.message),
            _ => (http_status, String::new()),
        };
        let message: String = message.chars().take(200).collect();
        let error = anyhow::anyhow!("Supabase Storage {action} failed: {status} {message}");
        (status, error)
    }
}

#[async_trait]
impl Storage for SupabaseStorage {
    async fn put(&self, key: &str, mime_type: &str, bytes: &[u8]) -> Result<()> {
        let response = self
            .request(reqwest::Method::POST, self.object_url(key)?)
            .header(reqwest::header::CONTENT_TYPE, mime_type)
            // Same behaviour as the local backend, so a retried write succeeds.
            .header("x-upsert", "true")
            .body(bytes.to_vec())
            .send()
            .await?;
        if !response.status().is_success() {
            return Err(Self::failure("upload", response).await.1);
        }
        Ok(())
    }

    async fn get(&self, key: &str) -> Result<Vec<u8>> {
        let response = self
            .request(reqwest::Method::GET, self.object_url(key)?)
            .send()
            .await?;
        if !response.status().is_success() {
            return Err(Self::failure("read", response).await.1);
        }
        Ok(response.bytes().await?.to_vec())
    }

    async fn delete(&self, key: &str) -> Result<()> {
        let response = self
            .request(reqwest::Method::DELETE, self.object_url(key)?)
            .send()
            .await?;
        if !response.status().is_success() {
            let (status, error) = Self::failure("delete", response).await;
            if status != "404" {
                return Err(error);
            }
        }
        Ok(())
    }

    async fn check(&self) -> Result<()> {
        let url = format!(
            "{}/storage/v1/bucket/{}",
            self.config.url, self.config.bucket
        );
        let response = self
            .request(reqwest::Method::GET, url)
            .timeout(std::time::Duration::from_secs(4))
            .send()
            .await?;
        if !response.status().is_success() {
            return Err(Self::failure("bucket check", response).await.1);
        }
        if response.json::<SupabaseBucket>().await?.public {
            bail!(
                "Supabase bucket {:?} is public; client documents need a private bucket",
                self.config.bucket
            );
        }
        Ok(())
    }

    fn backend_name(&self) -> &'static str {
        "supabase-private"
    }
}

#[async_trait]
impl Storage for VercelBlobStorage {
    async fn put(&self, key: &str, mime_type: &str, bytes: &[u8]) -> Result<()> {
        let response = self
            .http
            .put(self.url_for(key)?)
            .bearer_auth(&self.token)
            .header("x-api-version", "7")
            .header("x-content-type", mime_type)
            .header("x-add-random-suffix", "0")
            .body(bytes.to_vec())
            .send()
            .await?;
        if !response.status().is_success() {
            bail!("Vercel Blob upload failed: {}", response.status());
        }
        Ok(())
    }
    async fn get(&self, key: &str) -> Result<Vec<u8>> {
        let response = self
            .http
            .get(self.url_for(key)?)
            .bearer_auth(&self.token)
            .send()
            .await?;
        if !response.status().is_success() {
            bail!("Vercel Blob read failed: {}", response.status());
        }
        Ok(response.bytes().await?.to_vec())
    }
    async fn delete(&self, key: &str) -> Result<()> {
        let response = self
            .http
            .delete("https://blob.vercel-storage.com")
            .bearer_auth(&self.token)
            .json(&serde_json::json!({"urls": [self.url_for(key)?]}))
            .send()
            .await?;
        if !response.status().is_success() {
            bail!("Vercel Blob delete failed: {}", response.status());
        }
        Ok(())
    }
    async fn check(&self) -> Result<()> {
        // No request is made; a bad token shows up on the first read or write.
        Ok(())
    }
    fn backend_name(&self) -> &'static str {
        "vercel-blob"
    }
}

impl LocalStorage {
    pub async fn new(root: PathBuf) -> Result<Self> {
        tokio::fs::create_dir_all(root.join("objects"))
            .await
            .context("could not create storage root")?;
        let meta = tokio::fs::metadata(&root).await?;
        if !meta.is_dir() {
            bail!("storage root is not a directory");
        }
        Ok(Self { root })
    }

    fn path_for(&self, key: &str) -> Result<PathBuf> {
        if key.is_empty() || key.len() > 160 {
            bail!("invalid storage key (length {})", key.len());
        }
        let mut path = self.root.join("objects");
        for component in key.split('/') {
            if component.is_empty()
                || component == "."
                || component == ".."
                || component.contains('\\')
                || component.len() > 64
            {
                bail!("invalid storage key component {component:?} in {key:?}");
            }
            path.push(component);
        }
        Ok(path)
    }
}

#[async_trait]
impl Storage for LocalStorage {
    async fn put(&self, key: &str, _mime_type: &str, bytes: &[u8]) -> Result<()> {
        let path = self.path_for(key)?;
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let tmp = path.with_extension(format!("{}.tmp", Uuid::new_v4().simple()));
        tokio::fs::write(&tmp, bytes).await?;
        tokio::fs::rename(&tmp, &path).await?;
        Ok(())
    }

    async fn get(&self, key: &str) -> Result<Vec<u8>> {
        let path = self.path_for(key)?;
        tokio::fs::read(&path)
            .await
            .with_context(|| format!("object unavailable: {key}"))
    }

    async fn delete(&self, key: &str) -> Result<()> {
        let path = self.path_for(key)?;
        match tokio::fs::remove_file(path).await {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        }
    }

    async fn check(&self) -> Result<()> {
        if !tokio::fs::metadata(self.root.join("objects"))
            .await?
            .is_dir()
        {
            bail!("storage objects path is not a directory");
        }
        Ok(())
    }

    fn backend_name(&self) -> &'static str {
        "local-private"
    }
}

pub fn safe_filename(original: &str) -> String {
    let base = original.rsplit(['/', '\\']).next().unwrap_or(original);
    let cleaned: String = base.chars().filter(|c| !c.is_control()).take(180).collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    if trimmed.is_empty() {
        "document".to_string()
    } else {
        trimmed
    }
}

pub fn object_key(doc_id: Uuid, mime: &str) -> String {
    let ext = match mime {
        "application/pdf" => "pdf",
        "image/jpeg" => "jpg",
        "image/png" => "png",
        "image/webp" => "webp",
        "image/tiff" => "tiff",
        "image/gif" => "gif",
        "image/bmp" => "bmp",
        filetype::TEXT => "txt",
        filetype::HEIC => "heic",
        filetype::RTF => "rtf",
        filetype::DOC => "doc",
        filetype::XLS => "xls",
        filetype::DOCX => "docx",
        filetype::XLSX => "xlsx",
        filetype::PPTX => "pptx",
        filetype::ODT => "odt",
        filetype::ODS => "ods",
        filetype::ODP => "odp",
        _ => "bin",
    };
    // Random file name in a two-character shard directory.
    let shard = &doc_id.simple().to_string()[0..2];
    format!("{shard}/{}.{ext}", Uuid::new_v4().simple())
}

#[derive(Debug, Clone)]
pub struct SignedFileUrl {
    pub url: String,
    pub expires_at: chrono::DateTime<chrono::Utc>,
}

/// Signs short-lived file-access capabilities. The signature binds the user,
/// workspace and document, so a URL cannot be replayed for another document.
pub fn sign_file_url(
    config: &Config,
    document_id: Uuid,
    workspace_id: Uuid,
    user_id: Uuid,
    ttl_seconds: i64,
) -> Result<SignedFileUrl> {
    let exp = chrono::Utc::now().timestamp() + ttl_seconds;
    let payload = format!("v1.{document_id}.{workspace_id}.{user_id}.{exp}");
    let sig = hmac_sha256(&config.signing_secret, payload.as_bytes());
    let token = format!("{payload}.{}", base64_url(&sig));
    Ok(SignedFileUrl {
        url: format!("/api/v1/files/{token}"),
        expires_at: chrono::DateTime::from_timestamp(exp, 0).unwrap_or_else(chrono::Utc::now),
    })
}

pub struct VerifiedFileToken {
    pub document_id: Uuid,
    pub workspace_id: Uuid,
    pub user_id: Uuid,
}

pub fn verify_file_url(secret: &[u8], token: &str) -> Option<VerifiedFileToken> {
    let (payload, sig_b64) = token.rsplit_once('.')?;
    let parts: Vec<&str> = payload.split('.').collect();
    if parts.len() != 5 || parts[0] != "v1" {
        return None;
    }
    let sig = base64_decode(sig_b64)?;
    let expected = hmac_sha256(secret, payload.as_bytes());
    if sig.len() != expected.len() {
        return None;
    }
    let mut mac = Hmac::<Sha256>::new_from_slice(secret).ok()?;
    mac.update(payload.as_bytes());
    mac.verify_slice(&sig).ok()?;
    let document_id = Uuid::parse_str(parts[1]).ok()?;
    let workspace_id = Uuid::parse_str(parts[2]).ok()?;
    let user_id = Uuid::parse_str(parts[3]).ok()?;
    let exp: i64 = parts[4].parse().ok()?;
    if exp < chrono::Utc::now().timestamp() {
        return None;
    }
    Some(VerifiedFileToken {
        document_id,
        workspace_id,
        user_id,
    })
}

pub fn hmac_sha256(secret: &[u8], message: &[u8]) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret).expect("hmac accepts any key size");
    mac.update(message);
    mac.finalize().into_bytes().to_vec()
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

fn base64_url(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn base64_decode(value: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(value)
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filename_is_sanitized() {
        assert_eq!(safe_filename("../../etc/passwd"), "passwd");
        assert_eq!(safe_filename("C:\\temp\\invoice.pdf"), "invoice.pdf");
        assert_eq!(safe_filename("   "), "document");
        assert!(!safe_filename("bad\u{0000}name.pdf").contains('\u{0000}'));
    }

    #[test]
    fn signed_url_roundtrip_and_tamper_rejection() {
        let config = crate::config::tests::test_config();
        let doc = Uuid::new_v4();
        let ws = Uuid::new_v4();
        let user = Uuid::new_v4();
        let signed = sign_file_url(&config, doc, ws, user, 60).unwrap();
        let token = signed.url.rsplit('/').next().unwrap();
        let verified = verify_file_url(&config.signing_secret, token).unwrap();
        assert_eq!(verified.document_id, doc);
        assert_eq!(verified.workspace_id, ws);
        let tampered = token.replace(
            verified.document_id.to_string().as_str(),
            &Uuid::new_v4().to_string(),
        );
        assert!(verify_file_url(&config.signing_secret, &tampered).is_none());
        assert!(verify_file_url(&config.signing_secret, "garbage").is_none());
    }

    #[test]
    fn expired_url_is_rejected() {
        let config = crate::config::tests::test_config();
        let signed =
            sign_file_url(&config, Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4(), -5).unwrap();
        let token = signed.url.rsplit('/').next().unwrap();
        assert!(verify_file_url(&config.signing_secret, token).is_none());
    }

    type FakeObjects = std::sync::Arc<std::sync::Mutex<std::collections::HashMap<String, Vec<u8>>>>;

    /// A stand-in for the Supabase Storage HTTP API with its response format:
    /// failures are HTTP 400 with the real status in the body.
    async fn fake_supabase(secret_key: &str, bucket: &str) -> SupabaseStorage {
        use axum::body::Bytes;
        use axum::extract::{Path, State};
        use axum::http::{HeaderMap, StatusCode};
        use axum::response::{IntoResponse, Response};
        use axum::routing::get;

        fn failure(status: &str, message: &str) -> Response {
            let body = serde_json::json!({
                "statusCode": status, "error": message, "message": message
            });
            (StatusCode::BAD_REQUEST, axum::Json(body)).into_response()
        }
        fn authorized(headers: &HeaderMap) -> bool {
            let bearer = headers.get("authorization").map(|v| v.to_str().unwrap());
            match headers.get("apikey").map(|v| v.to_str().unwrap()) {
                Some("sb_secret_test") => bearer.is_none(),
                Some("legacy.jwt.key") => bearer == Some("Bearer legacy.jwt.key"),
                _ => false,
            }
        }
        let app = axum::Router::new()
            .route(
                "/storage/v1/bucket/{bucket}",
                get(
                    |Path(bucket): Path<String>, headers: HeaderMap| async move {
                        if !authorized(&headers) {
                            return failure("403", "Unauthorized");
                        }
                        match bucket.as_str() {
                            "documents" => axum::Json(serde_json::json!({"public": false})),
                            "open" => axum::Json(serde_json::json!({"public": true})),
                            _ => return failure("404", "Bucket not found"),
                        }
                        .into_response()
                    },
                ),
            )
            .route(
                "/storage/v1/object/documents/{*key}",
                get(
                    |State(objects): State<FakeObjects>, Path(key): Path<String>| async move {
                        match objects.lock().unwrap().get(&key) {
                            Some(bytes) => bytes.clone().into_response(),
                            None => failure("404", "Object not found"),
                        }
                    },
                )
                .post(
                    |State(objects): State<FakeObjects>,
                     Path(key): Path<String>,
                     headers: HeaderMap,
                     body: Bytes| async move {
                        assert!(authorized(&headers));
                        assert_eq!(headers["content-type"], "application/pdf");
                        let mut objects = objects.lock().unwrap();
                        if objects.contains_key(&key) && headers["x-upsert"] != "true" {
                            return failure("409", "The resource already exists");
                        }
                        objects.insert(key, body.to_vec());
                        StatusCode::OK.into_response()
                    },
                )
                .delete(
                    |State(objects): State<FakeObjects>, Path(key): Path<String>| async move {
                        match objects.lock().unwrap().remove(&key) {
                            Some(_) => StatusCode::OK.into_response(),
                            None => failure("404", "Object not found"),
                        }
                    },
                ),
            )
            .with_state(FakeObjects::default());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        SupabaseStorage::new(
            SupabaseStorageConfig {
                url,
                secret_key: secret_key.into(),
                bucket: bucket.into(),
            },
            reqwest::Client::builder().no_proxy().build().unwrap(),
        )
    }

    #[tokio::test]
    async fn supabase_storage_round_trip() {
        for key_kind in ["sb_secret_test", "legacy.jwt.key"] {
            let storage = fake_supabase(key_kind, "documents").await;
            storage.check().await.unwrap();
            let key = object_key(Uuid::new_v4(), "application/pdf");
            storage.put(&key, "application/pdf", b"one").await.unwrap();
            storage.put(&key, "application/pdf", b"two").await.unwrap();
            assert_eq!(storage.get(&key).await.unwrap(), b"two");
            storage.delete(&key).await.unwrap();
            // Deleting a missing object is fine, reading one is an error.
            storage.delete(&key).await.unwrap();
            let error = storage.get(&key).await.unwrap_err().to_string();
            assert!(error.contains("404"), "{error}");
            assert!(storage.get("../secrets").await.is_err());
        }
    }

    #[tokio::test]
    async fn supabase_storage_rejects_public_missing_or_forbidden_buckets() {
        let check = async |key: &str, bucket: &str| {
            let error = fake_supabase(key, bucket).await.check().await.unwrap_err();
            error.to_string()
        };
        assert!(check("sb_secret_test", "open").await.contains("is public"));
        assert!(check("sb_secret_test", "nope").await.contains("404"));
        let forbidden = check("wrong-key", "documents").await;
        assert!(forbidden.contains("403"));
        assert!(!forbidden.contains("wrong-key"));
    }
}
