//! Email over SMTP, so any mailbox or mail service works. Without SMTP
//! settings nothing is sent and the site says so.

use std::time::Duration;

use anyhow::{Context, Result};
use lettre::message::header::ContentType;
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

use crate::config::SmtpConfig;

pub async fn send(smtp: &SmtpConfig, to: &str, subject: &str, body: String) -> Result<()> {
    let message = Message::builder()
        .from(smtp.from.parse().context("MAIL_FROM is not an address")?)
        .to(to.parse().context("recipient is not an address")?)
        .subject(subject)
        .header(ContentType::TEXT_PLAIN)
        .body(body)?;
    // Port 465 is encrypted from the start; others switch to TLS before the
    // password is sent. Only a server on this machine may go without.
    let builder = if matches!(smtp.host.as_str(), "localhost" | "127.0.0.1") {
        AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&smtp.host)
    } else if smtp.port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)?
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)?
    };
    let mut builder = builder
        .port(smtp.port)
        .timeout(Some(Duration::from_secs(20)));
    if let Some((user, password)) = &smtp.login {
        builder = builder.credentials(Credentials::new(user.clone(), password.clone()));
    }
    builder.build().send(message).await?;
    Ok(())
}
