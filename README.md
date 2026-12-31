<p align="center">
  <a href="https://docunexa.io"><img src="docs/screenshots/home.png" alt="DocuNexa home page: a scanned EMI statement turned into a repayment table, over a valley at dusk" width="100%" /></a>
</p>

<h1 align="center">DocuNexa</h1>

<p align="center">
  <strong>Your documents, minus the retyping.</strong><br />
  <a href="https://docunexa.io">docunexa.io</a>
</p>

<p align="center">
  <a href="https://github.com/rritu-018/DocuNexa/actions/workflows/ci.yml"><img src="https://github.com/rritu-018/DocuNexa/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5468c4" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Rust-stable-5468c4?logo=rust&logoColor=white" alt="Rust stable" />
  <img src="https://img.shields.io/badge/Next.js-16-5468c4?logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-5468c4?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
</p>

DocuNexa gets the data you need out of your documents. It works best today with invoices, receipts and EMI or loan statements. Upload a file and say what data you need, such as "borrower, loan account, and a table of every EMI with principal and interest". OCR reads scans and photos, AI extracts what you asked for, and you get it back as values, lists or tables. Check it beside the file, then download it as Excel, CSV, PDF, Word, JSON, XML, HTML, Markdown or plain text.

- **Almost any file.** PDFs, scans, images, iPhone photos, Word, Excel, PowerPoint, OpenDocument, Rich Text and plain text.
- **In the form you need.** Ask in your own words, name the file type you want ("as an Excel file"), and change the request later without uploading again.
- **OCR built in.** Tesseract turns pages without text into text before anything is extracted.
- **It says when it isn't sure.** Missing values stay missing, and uncertain ones go to a person.
- **Your corrections stay.** Reading the file again never overwrites a value you fixed.
- **Invoices get extra checks.** Totals, tax, dates and possible duplicates are checked on invoices, receipts, credit notes and purchase orders.
- **You control the AI.** It needs an API key on the server, and a workspace owner or admin has to allow it. Without AI, built-in rules only find labels written exactly as you typed them.

![A made-up invoice open in DocuNexa: the file on the left, its data on the right, and the total that does not add up marked in red](docs/screenshots/document.png)

This repository holds the whole product: a Next.js website, a Rust API, a background worker, tests and Docker files. You can host it yourself.

It has **no** SOC 2, ISO 27001 or GDPR certification, and no payment processor is connected. The demo workspace is fictional and labelled as such.

---

## What works

| Area | Behaviour |
| --- | --- |
| Auth | Email/password signup and login, Argon2id hashes, opaque session tokens stored as SHA-256 hashes, HttpOnly `SameSite=Lax` cookies, session revocation, password reset flow, rate limits. |
| Workspaces | Per-workspace isolation enforced in every query. Owners, admins, members and reviewers have different permissions. A client-supplied workspace id is verified against membership. Owners and admins invite people with a link that works once, for one address, for 7 days; no email is sent. |
| Uploads | PDF; JPEG, PNG, WebP, TIFF, BMP, GIF and HEIC images; DOCX, DOC, XLSX, XLS, PPTX, ODT, ODS and ODP; and text files (TXT, RTF, CSV, JSON, XML, HTML, Markdown). Old `.ppt` files are not supported. Up to 10 files per batch and 15 MB per file by default. Types are detected from content server-side; PDFs must contain a trailer, and Office files are size-checked against zip bombs. HTML and other text is only ever served as `text/plain`. Browser MIME types and filenames are never trusted. The batch is read and size-checked before any file or row is written, so an over-limit batch leaves no partial documents. Files are written under random keys with private storage. |
| Typed requests | A free-text request (up to 2,000 characters) per upload batch, changeable later on each document. Answers can be single values, lists or tables. Items that are not found are flagged, quotes that do not occur in the document are discarded and lower the confidence, and human corrections survive a changed request. **Needs an AI provider**: without one, only labels written exactly as requested are matched, and the document says so. |
| Extraction | Poppler text layer, with Tesseract OCR for every page that has none (50 scanned pages per file by default), a deterministic rules extractor by default, and an optional OpenAI-compatible provider. Results keep evidence, page number and confidence basis; missing values stay missing, and skipped pages or truncated text are reported on the document. |
| Validation | Arithmetic, totals, currency/amount sanity, dates, confidence, document-type and duplicate checks. Critical failures block approval. |
| Review | Every correction requires a note and writes one immutable row per field to `document_field_corrections` (previous value, new value, note, actor); rows can only leave when their document is deleted. The audit event also records before/after values. Correcting an approved document sends it back to review. A later validation or extraction run cannot silently overwrite a human edit; `original_value` and `human_modified` are preserved. Critical overrides require an owner/admin and a written reason of at least 10 characters and are recorded as `waived`, never `passed`. |
| Duplicates | Fingerprint and field matching creates candidate pairs with reasons and scores. A person confirms, dismisses or defers. |
| Output | Each document downloads as Excel, CSV, PDF, Word, JSON, XML, HTML, Markdown or text. The format named in the request ("as a Word document") is offered first. PDF shows Latin, Greek, Cyrillic and Devanagari text; other scripts need another format, and the PDF says so. |
| Exports | Many documents as one file in any of those formats, generated by the worker, approved-only by default. CSV has one row per document with one extra column per requested field and no size limit; the other formats hold up to 2,000 documents, and Excel gives every kind of table its own sheet. An explicit choice includes unapproved records and the UI labels that choice with a warning. RFC 4180 quoting, UTF-8 BOM, CRLF rows and spreadsheet formula-injection neutralisation. Exports are private artifacts served through the API. |
| Audit | Append-only audit events with a database trigger that rejects `UPDATE` and `DELETE`. |
| Demo | `POST /api/v1/demo/start` creates a per-visitor user and a fictional workspace with seven documents, including one deliberately failed OCR scan. |

Required pages are implemented:

```
/                         /app                      /app/review
/login                    /app/documents            /app/duplicates
/signup                   /app/documents/upload     /app/exports
/forgot-password          /app/documents/[id]       /app/activity
/reset-password           /app/settings             /app/settings/members
/privacy                  /app/settings/billing     /terms
/product                  /workflow                 /about
```

---

## Screens

These use the fictional demo workspace. No customer data is shown.

| Home | Documents | Review |
| --- | --- | --- |
| [![Home](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Documents](docs/screenshots/document-library.png)](docs/screenshots/document-library.png) | [![Review](docs/screenshots/review-queue.png)](docs/screenshots/review-queue.png) |

### Look

The site uses a dark dusk theme: slate pages, periwinkle (`--brand`) for actions, and apricot (`--signal`) for anything waiting on a person. A switch at the top right of every page changes the whole site to a light version, and the browser remembers it. The typeface is Wix Madefor. All colours are set at the top of `frontend/src/app/globals.css`.

Inside the app the main button is plain ink or fog instead of periwinkle, so apricot stands out as the one thing to act on. Home shows the documents waiting for review as sheets of paper in front of the valley. Files can be dropped on any page, and `/` jumps to search.

The valley photograph is by [Thomas Bresson](https://commons.wikimedia.org/wiki/File:Vallee-brouillard.jpg), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), resized. The licence asks for this credit, so keep it in the site footer and on Home while the photo is used.

---

## Architecture

```
Browser
  ├── UI routes ──► Next.js (App Router, server components, client actions)
  └── /api/* ─────► Rust API (Next.js rewrite, locally and on Vercel)
                         │
                         └────────────────────────► PostgreSQL

Next.js server components
  │  runtime service binding to API; forwards dn_session / dn_workspace cookies
  ▼
Rust API (Axum)
  │  auth, workspace scoping          users, workspaces, documents,
  │  uploads, review, exports          fields, validations, jobs, audit
  │
  ├── private storage (local filesystem, Supabase or Vercel Blob)
  ├── short-lived HMAC file URLs bound to user + workspace + document
  │
  ▼
Worker (separate binary, same image)
  ├── claims jobs with FOR UPDATE SKIP LOCKED
  ├── leases (1800 s), 4 attempts per document over about 6 minutes, stale recovery
  ├── OCR → extraction → validation → duplicate detection
  └── export generation → private file in the chosen format
```

Two Rust crates keep the domain testable without a database:

- `docunexa-core` — models, amount parsing, extraction helpers, validation rules, duplicate scoring, CSV escaping.
- `docunexa-server` — Axum routes, SQLx persistence, auth, storage, providers, worker, demo seed.

Job leases are 30 minutes so a slow OCR/AI run is not reclaimed while still working. The trade-off is that a job whose worker process dies is only retried after the lease expires (plus the 60-second recovery sweep); there is no heartbeat.

---

## Quick start (Docker Compose)

Requirements: Docker with Compose v2.

```bash
cp .env.example .env
# Replace DOCUNEXA_SIGNING_SECRET with: openssl rand -base64 48
docker compose up --build
```

Open <http://localhost:3000>. The API is also exposed at <http://localhost:8080> (`/health`, `/health/ready`, `/metrics`).

Create the fictional demo account inside the compose database:

```bash
docker compose --profile tools run --rm seed
```

Then sign in with `demo@docunexa.local` / `DocuNexa-demo-2026`, or use **Open a demo workspace** on the home page to create a fresh per-visitor demo. Production builds hide the demo buttons unless built with `NEXT_PUBLIC_DOCUNEXA_DEMO=1`.

The compose file is a **local development/reference** setup: `DOCUNEXA_ENV=development`, HTTP cookies and the development demo password. For a real deployment, set `DOCUNEXA_ENV=production`, serve HTTPS, enable secure cookies, use a strong secret, and do not seed the demo account.

---

## Manual local setup

Requirements: Rust (stable), Node.js 22+, PostgreSQL 15+, `poppler-utils`, `tesseract-ocr` and, for iPhone photos, `libheif-examples`.

```bash
# 1. Database
createdb docunexa
# or: psql -c 'CREATE DATABASE docunexa'

# 2. API
cd backend
cp .env.example .env            # edit DATABASE_URL and the signing secret
cargo run --bin api             # runs migrations on startup, listens on :8080

# 3. Worker (separate terminal)
cd backend
cargo run --bin worker

# 4. Optional demo account
cd backend
cargo run --bin seed

# 5. Web (separate terminal)
cd frontend
cp .env.example .env.local      # API_URL and API_PROXY_URL point to the Rust API
npm install
npm run dev                     # http://localhost:3000
```

**To have typed requests understood, configure an AI provider** in `backend/.env` for both the API and the worker:

```bash
DOCUNEXA_PROVIDER=auto
OPENAI_API_KEY=...            # any OpenAI-compatible service
# OPENAI_BASE_URL=http://127.0.0.1:11434/v1   # e.g. a local Ollama
# OPENAI_MODEL=gpt-4o-mini
```

Set `OPENAI_BACKUP_MODEL` to have a second model answer when the first is overloaded or too slow; it can be at another provider.

### Email and contact details

Set `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD` and `MAIL_FROM` on the API and the worker to send password reset links by email. `DOCUNEXA_ALERT_EMAIL` gets a message, at most every six hours, when the AI has not answered three documents in a row.

The website reads these while it is built:

| Variable | Effect |
|---|---|
| `NEXT_PUBLIC_EMAIL_ENABLED=1` | The reset page says that an email is sent. Set it together with `SMTP_HOST`. |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Contact address on the reset page, the terms and the privacy notice. |
| `NEXT_PUBLIC_OPERATOR_NAME` | Who runs the site, in the terms and the privacy notice. With a support address set as well, the "template" notice on both pages goes away, so have them reviewed first. |

Without `OPENAI_API_KEY`, extraction uses the deterministic rules provider and the UI labels the provider. With `DOCUNEXA_PROVIDER=openai` and a key, the OpenAI-compatible provider is used; `DOCUNEXA_PROVIDER=auto` enables it only when a key exists. Either way, a workspace's documents go to it only after an owner or admin allows it under Settings > AI permissions.

### Environment

- Backend: see [`backend/.env.example`](backend/.env.example). The only required value is `DATABASE_URL`. Production additionally requires `DOCUNEXA_SIGNING_SECRET` (32+ chars, not the example value) and secure cookies.
- Frontend: see [`frontend/.env.example`](frontend/.env.example). `DOCUNEXA_API_URL` is the address of the API; `DOCUNEXA_API_PROXY_URL` optionally overrides it for the `/api/*` proxy.
- Compose: see [`.env.example`](.env.example).

Vercel hosts the frontend only; the API, worker, database and file storage run elsewhere, such as a VPS. Set `DOCUNEXA_API_URL` in the Vercel project to the public address of the API (for example `https://api.example.com`) and redeploy: server components and the `/api/*` proxy both use it. On the backend, set `DOCUNEXA_PUBLIC_ORIGIN` to the address of the Vercel site and `DOCUNEXA_COOKIE_SECURE=true`.

### Using Supabase

Supabase can host the database and the private files. The API and worker stay the only clients; login, roles and file links still belong to DocuNexa.

1. Create a project and turn the Data API off. Row level security is enabled on every table with no policies, so its public roles would see no rows anyway.
2. Create a private Storage bucket named `documents`, with a file size limit at or above `DOCUNEXA_MAX_UPLOAD_MB`.
3. Set `DATABASE_URL` to the direct connection or the session pooler (port 5432) with `?sslmode=require`. Do not use the transaction pooler (port 6543). With `deploy/docker-compose.prod.yml`, set `DOCUNEXA_DATABASE_URL` instead.
4. Set `DOCUNEXA_STORAGE_BACKEND=supabase`, `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

Changing the storage backend does not move files that are already stored.

### Training your own model

DocuNexa can collect approved documents, train Qwen on them and try the result beside the live extractor.

1. **Consent.** An owner or admin picks a training option under Settings > AI permissions. It is off by default.
2. **Export.** `training export --name first --out export.jsonl` saves approved documents from those workspaces, with contact and bank details masked by pattern. Check a sample, because patterns can miss some. Documents drafted by an AI provider are skipped, because its terms may forbid training on its answers. Documents with a typed request are skipped too. So a workspace adds training data while the built-in rules read its documents.
3. **Train.** Fine-tune the model on a GPU machine with the export. Training is not part of this repository or the deployed app.
4. **Try it.** Serve the model, set `SHADOW_MODEL_BASE_URL` and `SHADOW_MODEL_NAME`, and restart the worker. It reads each new document after the live extractor has finished, and its answers are only saved.
5. **Compare.** `training compare` scores both against the approved values.

From source, run the commands with `cargo run --bin training --`. In the production stack, use `docker compose -f deploy/docker-compose.prod.yml run --rm worker training ...` and write the export to `/data/documents`.

---

## API overview

All business routes live under `/api/v1`. Errors use `{ "error": { "code", "message", "details"? } }`; validation details map to form fields in the UI.

| Method and path | Purpose |
| --- | --- |
| `POST /auth/signup`, `/auth/login`, `/auth/logout` | Account and session lifecycle |
| `GET /auth/me` | Current user, memberships, active workspace |
| `POST /auth/active-workspace` | Select a workspace (membership verified) |
| `POST /auth/forgot-password`, `/auth/reset-password`, `/auth/change-password` | Credential recovery, and changing a password under Settings |
| `POST /demo/start` | Create a fictional demo workspace |
| `GET/POST /workspaces` | List/create workspaces |
| `GET /workspaces/members` | List members |
| `PATCH/DELETE /workspaces/members/{user_id}` | Change role / remove member |
| `GET/POST /workspaces/invites`, `DELETE /workspaces/invites/{id}` | List, create or cancel invitations (owner or admin) |
| `POST /invites/preview`, `POST /invites/accept` | Open and accept an invitation link |
| `GET/PATCH /settings` | Workspace defaults and validation settings |
| `GET/POST /documents` | List with filters / multipart upload (`files`, optional `instructions`) |
| `POST /documents/{id}/extract` | Extract again with new `instructions` (not for approved documents) |
| `GET/DELETE /documents/{id}` | Detail / delete |
| `GET /documents/{id}/result` | Extracted data as a file. `?format=` is `xlsx`, `csv`, `pdf`, `docx`, `json`, `xml`, `html`, `md` or `txt`; without it, the format the request asked for, then Excel |
| `GET /documents/{id}/file-url` | Fresh signed capability URL |
| `PATCH /documents/{id}/fields` | Human corrections |
| `POST /documents/{id}/validate` | Re-run validation (not for approved documents) |
| `POST /documents/{id}/retry` | Requeue failed processing |
| `POST /documents/{id}/approve` | Approve, optionally with an override reason |
| `POST /documents/{id}/reject` | Reject with a reason |
| `GET /documents/{id}/activity` | Per-document audit trail |
| `GET /review` | Review queue |
| `GET /duplicates` | Duplicate candidates |
| `POST /duplicates/{id}/resolve` | Confirm, dismiss or defer |
| `GET/POST /exports` | List/create exports, with a `format` as above (CSV when absent) |
| `GET /exports/{id}/download`, `DELETE /exports/{id}` | Download or delete a finished export |
| `GET /activity` | Workspace audit timeline |
| `GET /dashboard` | Counts used by the overview |
| `GET /files/{token}` | Signed private file download |

Operational endpoints: `GET /health`, `GET /health/ready`, `GET /metrics` (bearer token via `DOCUNEXA_METRICS_TOKEN`; in production it is switched off until a token is set). Queue sizes come from the database; the job, OCR, AI and export counters are kept by the worker, which has no endpoint, so the API reports them as 0.

---

## Security model (and its limits)

- Passwords use Argon2id. Session tokens are random 256-bit values; only SHA-256 hashes are stored.
- Sessions are HttpOnly and `SameSite=Lax`, with `Secure` in production. Unsafe requests also check `Origin` when present.
- Every document, field, validation, duplicate, export and audit query is scoped by the verified workspace id. Cross-workspace reads return `404`; a forged `x-workspace-id` selection returns `403`. A stale `dn_workspace` cookie falls back to the first membership instead of failing every page, and logout clears both cookies.
- Uploads are validated by magic bytes and PDF trailer; filenames are sanitised. Files are never served from a public directory.
- File URLs are HMAC-signed and bound to the user, workspace and document, expiring after five minutes.
- Audit events are append-only at the database level.
- Login, signup, password reset, upload and export endpoints are rate-limited in-process.

Honest limits:

- Local filesystem storage is not encrypted at rest by the application. Use encrypted volumes or a hosted storage backend in a real deployment.
- The OCR text of each processed document and the raw AI output are stored in PostgreSQL. They are deleted with the document.
- Withdrawing training consent deletes the saved training copies. It does not change a model that was already trained or an export file you already downloaded.
- Rate limiting is per process, not distributed.
- There is no outbound email integration. The forgot-password flow returns a reset token only in development (`DOCUNEXA_DEV_EXPOSE_RESET_TOKEN`); production deployments must connect an email provider.
- Typed requests and document text are sent to the configured AI provider. Use a self-hosted model for documents that must not leave your network.
- There is no S3 backend, virus scanner, SSO, SCIM, webhook system or payment processor.
- Invitations are links that an owner or admin copies and sends; DocuNexa does not email them.
- Billing is informational. No plan, price, invoice or subscription is fabricated.

---

## Tests and verification

### Commands

```bash
# Backend
cd backend
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace -- --test-threads=1

# Frontend
cd frontend
npm run lint
npm run typecheck
npm run build

# Integration tests need a disposable database (schema is truncated per test):
createdb docunexa_test
export DOCUNEXA_TEST_DATABASE_URL=postgres://docunexa@127.0.0.1:55432/docunexa_test
cargo test -p docunexa-server --test integration -- --test-threads=1
```

The integration suite (`backend/crates/docunexa-server/tests/integration.rs`) covers:

1. unauthenticated access, cross-workspace document reads, forged `x-workspace-id` rejection, stale `dn_workspace` fallback and cookie clearing on logout;
2. magic-byte spoofing, truncated PDFs and the exact job row created by a valid upload;
3. mixed upload batches (`207` with valid files kept), spoofed entries rejected and reviewers forbidden from uploading;
4. six-file batches succeeding under the ten-file default, and an over-limit batch returning `400` with zero documents or jobs written;
5. exclusive job claiming, leases, backoff and terminal retry exhaustion;
6. human corrections surviving a validation re-run, including audit events;
7. correction notes being required (`422`), two successive corrections producing two history rows with previous/new values, history rows rejecting `UPDATE`, and audit metadata carrying before/after values;
8. the worker's field upsert preserving both `original_value` and `current_value` on a human-modified field;
9. approval blockers, short override reasons, member-level override refusal, owner override and `waived` validation status;
10. failed documents refusing approval and rejection;
11. duplicate resolution scoped to the workspace, with audit history;
12. literal `%` handling in search, invalid date ranges and clamped pagination;
13. single-use password reset tokens, session revocation and login with the new password;
14. a real worker-generated CSV export with formula-injection neutralisation, RFC 4180 escaping, an approved-only default and exclusion of unapproved rows;
15. the request choosing the download format, every format being produced, column order, and exports that can be deleted;
16. invitations that work once, only for the invited address, and can be replaced or cancelled;
17. the hourly clean-up removing expired sessions and demo workspaces but nothing in use;
18. small body limits on open endpoints and a protected `/metrics`;
19. corrections reopening approved documents and finding new duplicates;
20. a crashing job that does not stop the worker, and finished jobs that cannot be failed afterwards;
21. unusual input being refused instead of causing a server error, and password changes ending other sessions.

CI runs all of these on every push and pull request.

No AI benchmark, accuracy percentage, customer count or certification is asserted anywhere in this repository.

---

## Layout

```
backend/
  Cargo.toml                     workspace of two crates
  crates/docunexa-core/        domain models, validation, duplicates, output formats
  crates/docunexa-server/      API, worker, auth, storage, providers, seed
    src/routes/                  auth, workspaces, settings, documents, review
    src/services/                documents, jobs, worker, consent, training, audit
    tests/integration.rs         PostgreSQL integration tests
  migrations/0001_init.sql       schema, indexes, audit immutability trigger
  migrations/0002_document_field_corrections.sql  per-field correction history
  migrations/0003_supabase_and_training.sql       OCR text, model runs, consent, RLS
  migrations/0004_custom_extraction.sql           typed requests and their answers
  migrations/0005_shadow_model.sql                workspace-only datasets, background run index
  migrations/0006_output_formats_and_invites.sql  output formats, invitations
  Dockerfile                     API/worker/seed image with OCR dependencies
frontend/
  src/app/                       marketing, auth, app routes
  src/components/                custom Radix-based UI and app shell
  src/lib/                       API client, formatters, document field metadata
  Dockerfile                     standalone Next.js image
deploy/
  docker-compose.prod.yml        whole stack on one server
  docker-compose.vps.yml         backend only, for a VPS with the website on Vercel
docs/
  docker.md                      how the images and containers fit together
  screenshots/                   README screenshots (fictional demo workspace)
.github/workflows/               CI checks, and image builds after CI passes on main
docker-compose.yml               local stack: db, api, worker, web, optional seed
```

---

## Production checklist

1. Serve the web app and API over HTTPS; set `DOCUNEXA_ENV=production`, `DOCUNEXA_COOKIE_SECURE=true`, and a unique `DOCUNEXA_SIGNING_SECRET`.
2. Use managed PostgreSQL with backups and point-in-time recovery; run migrations once before scaling API replicas.
3. Put private files on encrypted storage (or use the Supabase backend) and configure lifecycle/retention.
4. Set the SMTP variables so password resets are emailed; invitation links are copied and sent by hand.
5. Configure log/metrics collection; protect `/metrics` with `DOCUNEXA_METRICS_TOKEN`.
6. Review the validation rules and confidence threshold with the people who will approve documents.
7. Run the integration suite against a disposable database in CI, as `.github/workflows/ci.yml` does.

---

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup, the verification
commands and the project's honesty rules. Security reports should use GitHub's
private vulnerability reporting as described in [`SECURITY.md`](SECURITY.md).

---

## License

MIT. See [LICENSE](LICENSE).
