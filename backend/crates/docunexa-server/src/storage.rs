use std::path::PathBuf;

use anyhow::{Context, Result, bail};
use async_trait::async_trait;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::config::Config;
use crate::filetype;

#[async_trait]
pub trait Storage: Send + Sync {
    async fn put(&self, key: &str, mime_type: &str, bytes: &[u8]) -> Result<()>;
    async fn get(&self, key: &str) -> Result<Vec<u8>>;
    async fn delete(&self, key: &str) -> Result<()>;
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
        if key.is_empty()
            || key.len() > 160
            || key
                .split('/')
                .any(|c| c.is_empty() || c == "." || c == ".." || c.contains('\\'))
        {
            bail!("invalid storage key");
        }
        Ok(format!(
            "https://blob.vercel-storage.com/{}",
            key.split('/')
                .map(|s| urlencoding::encode(s).to_string())
                .collect::<Vec<_>>()
                .join("/")
        ))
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
}
