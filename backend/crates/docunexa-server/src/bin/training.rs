use std::io::Write;

use anyhow::{Context, Result, bail};
use docunexa_server::config::Config;
use docunexa_server::services::training::{
    CRITICAL_FIELDS, ExportOptions, ModelScore, compare_models, export_dataset,
};
use docunexa_server::{db, init_tracing};

const USAGE: &str = "Usage:
  training export --name NAME --out FILE.jsonl [--workspace ID] [--teacher-model MODEL]...
      Save approved documents as training data. Without --workspace, uses every
      workspace that allows a shared model. Documents drafted by an AI model are
      included only if that model is listed with --teacher-model. List a model
      only if its provider's terms let you train on its answers.
  training compare [--days 30]
      Score the background model and the live extractor on approved documents.";

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::dotenv().ok();
    init_tracing(false);
    let mut args = std::env::args().skip(1);
    let command = args.next().unwrap_or_default();
    let (mut name, mut out, mut workspace_id) = (None, None, None);
    let (mut teacher_models, mut days) = (Vec::new(), 30);
    while let Some(flag) = args.next() {
        let value = args
            .next()
            .with_context(|| format!("{flag} needs a value"))?;
        match (command.as_str(), flag.as_str()) {
            ("export", "--name") => name = Some(value),
            ("export", "--out") => out = Some(value),
            ("export", "--workspace") => {
                workspace_id = Some(value.parse().context("--workspace must be an ID")?)
            }
            ("export", "--teacher-model") => teacher_models.push(value),
            ("compare", "--days") => days = value.parse().context("--days must be a number")?,
            _ => bail!("unknown option {flag}\n{USAGE}"),
        }
    }
    match command.as_str() {
        "export" => {
            let options = ExportOptions {
                name: name.context("--name is required")?,
                workspace_id,
                teacher_models,
            };
            let out = out.context("--out is required")?;
            // Open the file first, so a bad path does not leave a dataset behind.
            let mut file = private_file(&out)?;
            let pool = connect().await?;
            let result = export_dataset(&pool, &options).await;
            let (summary, lines) = match result {
                Ok(done) => done,
                Err(err) => {
                    std::fs::remove_file(&out).ok();
                    return Err(err);
                }
            };
            file.write_all(lines.as_bytes())?;
            println!(
                "Saved {out}: {:?} from {} vendors",
                summary.exported, summary.vendors
            );
            for (reason, count) in &summary.skipped {
                println!("Skipped {count}: {reason}");
            }
            println!("This file holds client data. Delete it when training is done.");
        }
        "compare" => {
            let scores = compare_models(&connect().await?, days).await?;
            if scores.is_empty() {
                println!("No approved documents with a background answer in the last {days} days.");
            }
            for (model, c) in &scores {
                println!("\n{model}");
                table("All documents", &c.all);
                table("Vendors never used for training", &c.unseen_vendors);
            }
            if !scores.is_empty() {
                println!(
                    "\nReviewers start from the live answers and can miss a mistake in them, \
                     so these numbers favour the live extractor."
                );
            }
        }
        _ => bail!("{USAGE}"),
    }
    Ok(())
}

async fn connect() -> Result<sqlx::PgPool> {
    let pool = db::connect(&Config::from_env()?).await?;
    db::migrate(&pool).await?;
    Ok(pool)
}

fn private_file(path: &str) -> Result<std::fs::File> {
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options
        .open(path)
        .with_context(|| format!("could not create {path}; it must not exist yet"))
}

fn table(title: &str, (live, background): &(ModelScore, ModelScore)) {
    println!("  {title} ({} documents)", live.documents);
    if live.documents == 0 {
        return;
    }
    let percent = |n: usize| format!("{:.1}%", 100.0 * n as f64 / live.documents as f64);
    println!("    {:<20}{:>10}{:>12}", "", "live", "background");
    for (i, field) in CRITICAL_FIELDS.iter().enumerate() {
        println!(
            "    {field:<20}{:>10}{:>12}",
            percent(live.correct[i]),
            percent(background.correct[i])
        );
    }
    println!(
        "    {:<20}{:>10}{:>12}",
        "all six correct",
        percent(live.all_correct),
        percent(background.all_correct)
    );
    println!(
        "    {:<20}{:>10}{:>12}",
        "no answer",
        percent(live.failed),
        percent(background.failed)
    );
}
