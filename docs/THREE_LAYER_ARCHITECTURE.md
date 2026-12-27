# Three-Layer Architecture: Frontend, Middleware, Backend

This document splits PaperTrail into three layers:

1. **Frontend** — the Next.js web application users interact with.
2. **Middleware** — third-party APIs and ML/model integrations: the Java pre-processing file-segregation API, the LLM API (OpenAI, Anthropic, or self-hosted), and the LoRA post-processing adaptation / self-hosted model platform.
3. **Backend** — PaperTrail's own system of record and orchestration (Rust API, Rust worker, PostgreSQL, private storage), including the Docker containers from the production plan.

> **Status:** this is a target architecture proposal. In the repository today, there is no separate middleware service, no Java API, no Anthropic adapter, no LoRA adapter and no self-hosted model training pipeline. The current codebase has a Rust API/worker with a deterministic extractor and an optional OpenAI-compatible provider call in `backend/crates/papertrail-server/src/providers.rs`. Sections below mark clearly what exists versus what is proposed.

Related documents:
- [`BACKEND_DOCKERIZATION.md`](BACKEND_DOCKERIZATION.md) — container implementation details.
- [`DEPLOYMENT_PLAN.md`](DEPLOYMENT_PLAN.md) — Hostinger VPS + Coolify deployment workflow.

---

## 1. The split at a glance

| Layer | Responsibility | Owns system of record? | Talks to | Production containers |
| --- | --- | --- | --- | --- |
| **Frontend** | UI, forms, server-rendered pages, client interactions, API calls | No | Backend public API only | `web` (Next.js standalone) |
| **Middleware** | Third-party APIs and model integrations: Java pre-processing segregation, LLM extraction providers, LoRA post-processing segregation, self-hosted model serving/training | No | Backend (service calls); external providers or self-hosted GPU inference | Separate middleware deployment (see Section 4.5); not in the backend Compose stack |
| **Backend** | Auth, workspace isolation, document records, upload validation, job queue, OCR, validation rules, human review, duplicates, exports, audit, file storage | **Yes** | PostgreSQL, private storage, middleware, frontend | `db`, `api`, `worker` |

Core rule: **data and decisions live in the backend; external intelligence and third-party calls live in middleware.** The frontend never talks directly to middleware or to an LLM provider, and middleware never writes directly to PaperTrail's database.

```
┌─────────────────────────────────────────────────────────────────────┐
│ FRONTEND                                                            │
│  Next.js App Router (web)                                           │
│  marketing/auth/app pages · server components · client actions      │
│  calls only /api/v1/* on the backend (proxied same-origin)          │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTPS, pt_session cookie
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ BACKEND                                                             │
│  api (Axum)  ── auth · workspace scoping · uploads · review ·       │
│                exports · audit read · validation triggers           │
│  worker      ── job claim/lease · OCR · deterministic extraction ·  │
│                validation · duplicates · CSV export                 │
│  db          ── postgres:16-alpine (system of record)               │
│  storage     ── private files volume (/data/documents) or Blob      │
└───────────────┬─────────────────────────────────────────────────────┘
                │ private service calls (token/mTLS), no browser access
                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ MIDDLEWARE                                                          │
│  1. Java pre-processing API   → file segregation BEFORE processing  │
│  2. LLM API gateway           → OpenAI / Anthropic / self-hosted    │
│  3. LoRA post-processing      → segregation/classification AFTER    │
│  4. Self-hosted model platform→ serving + company-data training     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. Frontend layer

**Directory:** `frontend/`

| Piece | Files | Role |
| --- | --- | --- |
| Routes | `src/app/` | Marketing/legal, auth pages (`login`, `signup`, `forgot-password`, `reset-password`), and workspace pages (`/app`, documents, review, duplicates, exports, activity, settings) |
| Server API client | `src/lib/api/server.ts` | Calls the backend from server components, forwards `pt_session` / `pt_workspace` cookies, redirects unauthenticated users |
| Browser API client | `src/lib/api/client.ts` | Same-origin fetch for interactive mutations and validation error mapping |
| Types | `src/lib/api/types.ts` | Shared request/response DTO shapes mirroring the backend |
| Field metadata | `src/lib/document-fields.ts` | Field labels/grouping used in review forms |
| Components | `src/components/` | App shell, Radix-based UI primitives, status badges, marketing components |

**Boundaries**

- Calls only the backend's public `/api/v1/*` routes; never holds provider API keys and never calls middleware directly.
- Uses backend-issued signed file URLs for viewing/downloading private documents and exports.
- The Docker container for this layer is `web` (Next.js standalone image built from `frontend/Dockerfile`). In production it is the only container mapped to the public domain; `/api/*` is rewritten internally to `api:8080`.

**Impact of adding middleware:** no frontend rewrite is required if the backend keeps the same `/api/v1` contract. If middleware classifications/routing labels are shown (e.g. a pre-processing category or LoRA routing label), the backend exposes them as fields in existing document/review DTOs; the frontend still talks only to the backend.

---

## 3. Middleware layer (proposed)

Middleware is the only layer that talks to external/third-party APIs and ML models. It is **not a second source of truth** and has no authorization role: every request is called by the backend, and every response is treated as untrusted input until the backend validates and stores it.

### 3.1 Java API — pre-processing file segregation

**Purpose:** segregate/route files **before** processing (OCR/extraction/validation) begins.

Proposed responsibilities:

- Accept a batch manifest or individual uploaded file reference from the backend worker (bytes or a short-lived internal download reference).
- Classify/group/segregate files before the expensive pipeline: e.g. document family/lane (`invoice`, `receipt`, `credit_note`, `purchase_order`, `unsupported`), split/merge suggestions for multi-file batches, quarantine/routing for unsupported or suspicious items.
- Return a deterministic manifest with a reason and confidence per item:

```json
{
  "request_id": "…",
  "items": [
    {
      "document_id": "…",
      "route": "invoice_processing_lane",
      "segregation_label": "supplier_invoice",
      "confidence": 0.92,
      "reason": "pdf text layer matched invoice header",
      "quarantine": false
    }
  ],
  "model_version": "java-preprocess-<version>"
}
```

Design notes:

- **Not authoritative:** the backend keeps its existing magic-byte/PDF-trailer upload validation and remains the final gate for accepted document types. Java output is stored as preprocessing evidence/classification and drives worker routing.
- **Where it runs:** ideally as a step at the start of the `process_document` job (after upload validation, before OCR/extraction), so retries are durable and the upload request stays fast. A synchronous call from the upload endpoint is possible but increases upload latency and failure coupling.
- **Failure handling:** retryable errors mark the job for backoff/retry; after max attempts the document fails with a clear processing state. Never accept a file solely because Java returned success, and never drop a valid upload silently.
- **Deployment:** container `middleware-java-preprocess` (or an independently deployed Java service) on the private network. It is stateless and needs no PaperTrail database access.

### 3.2 LLM API — extraction provider

**Purpose:** turn OCR/text content into structured document fields with evidence and confidence.

Target gateway behavior (single `middleware-gateway` service or provider adapter layer inside middleware):

- Support provider modes:
  - OpenAI-compatible chat-completions API (current repo capability, currently called from Rust `providers.rs`),
  - Anthropic API (proposed; requires an adapter, prompt format, schema handling and integration tests),
  - self-hosted OpenAI-compatible endpoint (proposed; see Section 3.4).
- Use structured JSON output and validate the response against the extraction schema; malformed model output is rejected/retried rather than stored as facts.
- Preserve evidence: field value, source page, confidence basis, provider/model identifier; missing fields stay missing (do not invent values).
- Own all provider credentials/timeouts/rate limits/retries/fallback policy in middleware. Target state removes `OPENAI_API_KEY` from the backend API/worker environment; the backend only knows the middleware URL and service credential.
- Return the provider/model/version alongside the result so the backend can store it in extraction-run/audit metadata and the UI can label which provider produced a result.

Current vs target:
- **Current:** `papertrail-server/src/providers.rs` directly performs OCR/text handling and calls an OpenAI-compatible endpoint when configured (`PAPERTRAIL_PROVIDER=openai|auto`), with deterministic rules as the default. No Anthropic support exists yet.
- **Target:** the call moves behind the middleware gateway. The deterministic rules extractor remains in the backend (`papertrail-core`) as a safe default/fallback, because it is internal logic, not a third-party API.

### 3.3 LoRA adaptation — post-processing segregation

**Purpose:** segregate/route/classify documents **after** processing (after extraction/validation), using a LoRA-adapted model.

Proposed responsibilities:

- Consume extracted fields, validation results and OCR text summary (not raw credentials or unrelated data) from the backend worker.
- Return advisory routing/classification labels, e.g. which review lane, business category, or grouping the document belongs to, plus confidence and the adapter/model version:

```json
{
  "document_id": "…",
  "labels": [
    { "key": "routing_lane", "value": "ap_invoices", "confidence": 0.88 }
  ],
  "adapter": "papertrail-postprocess-v3",
  "base_model": "…"
}
```

Design notes:

- **Advisory only:** backend/UI decide review routing and approvals. A LoRA suggestion never approves a document, overrides a critical validation failure, or replaces a human edit.
- **Post-processing step:** runs after extraction + validation; classification output is stored as evidence/audit metadata. If the LoRA service is unavailable, the document remains processed with a "post-processing unavailable" status and falls back to default/manual review routing — do not fail or lose the extracted record.
- **Segregation contract:** labels and routing suggestions are versioned; changing adapter/model versions must be traceable per document. Shadow-mode evaluation (log suggestions without acting on them) is recommended before enabling automatic routing.
- **Deployment:** self-hosted inference endpoint (`middleware-inference`) serving a base model with PEFT/LoRA adapters, or a managed endpoint exposed through the middleware gateway. Not part of the backend containers.

### 3.4 Self-hosted model platform (company-data training)

As the project grows, middleware can own a self-hosted model trained only on company data:

- **Serving:** private OpenAI-compatible or internal inference server (for example vLLM/TGI/Ollama-style deployment) with the base model plus LoRA adapters for extraction or post-processing classification.
- **Training/adaptation pipeline:** an offline job (not exposed publicly, not in the request path) that trains/tunes LoRA adapters on approved, company-owned corrections and reviewed documents. Training data should come from backend exports/audit-approved datasets, with workspace consent and retention rules defined by the company.
- **Model registry/versioning:** version base models and adapters; store which version processed each document; support rollback and side-by-side evaluation.
- **Isolation:** training runs and model artifacts stay in the middleware environment. In a fully self-hosted mode, document content never leaves the company network/VPC for inference or training.
- **Containers (if self-hosted):** `middleware-inference` (serving), `middleware-trainer` (offline job/pipeline), optional artifact storage. GPU requirements, scaling and hosting (separate GPU VPS or managed GPU) are deployment decisions, not part of the backend Compose stack.

### 3.5 Middleware deployment modes

| Mode | Java pre-processing | LLM extraction | LoRA post-processing | Secrets location |
| --- | --- | --- | --- | --- |
| **A. External API mode** | Self-hosted middleware container or external Java service | OpenAI or Anthropic SaaS via middleware gateway | Self-hosted middleware inference or managed endpoint | Middleware env/secrets only |
| **B. Fully self-hosted mode** | Self-hosted middleware container | Self-hosted base model (no external provider) | Self-hosted LoRA adapters + base model | Internal only; no third-party outbound calls |
| **C. Hybrid** | Self-hosted middleware container | External provider per workspace/provider flag, or self-hosted fallback | Self-hosted LoRA inference | Gateway holds provider keys; backend holds none |

The backend only depends on one stable middleware contract. Switching from A to B or C changes middleware routing, not backend DB schema or frontend code (beyond displaying the provider/model label the backend returns).

---

## 4. Backend layer

**Directories:** `backend/` (Rust Cargo workspace: `crates/papertrail-core`, `crates/papertrail-server`, `migrations/`).

### 4.1 Responsibilities and module mapping

| Responsibility | Where it lives |
| --- | --- |
| Domain models, amount parsing, validation rules, duplicate scoring, CSV rules | `crates/papertrail-core/src/` (`models`, `extraction`, `validation`, `duplicates`, `csv`) |
| HTTP API routes and DTOs | `crates/papertrail-server/src/routes/` (`auth`, `workspaces`, `settings`, `documents`, `review`) |
| Auth, password hashing, sessions, cookies, CSRF/origin guard | `auth.rs`, `middleware.rs`, `routes/auth.rs` |
| Document services, job queue, worker loop, audit, seed | `services/` (`documents`, `jobs`, `worker`, `audit`, `seed`) |
| OCR + extraction providers | `providers.rs`; OCR uses local Poppler/Tesseract in the worker image. Target: external/LLM calls move to middleware; deterministic extraction stays here |
| Private storage adapter | `storage.rs` (`LocalStorage` volume or `VercelBlobStorage`) |
| Schema, indexes, immutability triggers | `migrations/0001_init.sql`, `0002_document_field_corrections.sql` |
| Binaries | `bin/api.rs`, `bin/worker.rs`, `bin/seed.rs` (all built from the same backend image) |

The backend remains responsible for: authentication and membership checks, workspace-scoped queries, upload validation (magic bytes, PDF trailer), durable job claiming with `FOR UPDATE SKIP LOCKED`, leases/retries, human corrections with required notes and immutable history, approval blockers/overrides, duplicate resolution, exports, and append-only audit events.

### 4.2 Backend containers (from the Docker plan)

Only the backend containers are listed here; `web` belongs to the frontend layer, and `seed` is a local/demo utility excluded from the production stack.

| Container | Image | Command / role | Ports | Persistent data | Healthcheck |
| --- | --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | System of record: users, workspaces, documents, fields, validations, duplicate candidates, jobs, audit events | Internal `5432` only | Named volume `pgdata` | `pg_isready -U ... -d ...` |
| `api` | Built from `backend/Dockerfile` | `/usr/local/bin/api` — Axum API, auth, workspace scoping, uploads, review, exports; runs migrations at boot | Internal `8080` only | Volume `files` at `/data/documents` | `GET /health/ready` (checks DB + storage) |
| `worker` | Same backend image | `/usr/local/bin/worker` — claims jobs, OCR → extraction → validation → duplicates, generates CSV exports; calls middleware for Java pre-processing, LLM extraction and LoRA post-processing | Not exposed; no HTTP server | Same `files` volume | Disabled in Compose (image healthcheck targets API port) |

Backend runtime topology:

```
        web (frontend container)
             │ internal HTTP /api/*
             ▼
        api (backend container, :8080)
          │            │
          │            └──► db (postgres:16-alpine, :5432)
          │                    └── volume: pgdata
          ├──► volume: files (/data/documents)
          │
        worker (same backend image, no public port)
          ├──► db (claims processing_jobs)
          ├──► volume: files (read uploads, write exports)
          └──► middleware (private service calls)
```

### 4.3 Which backend code goes into which container

| Piece | Container(s) | Notes |
| --- | --- | --- |
| HTTP server, routes, auth/session middleware, CORS/CSRF/security headers, DTO serializers | `api` | Listens on `:8080`, internal only |
| SQLx pool/migrations, schema, triggers, indexes | `db` + both `api`/`worker` | API runs migrations first; worker starts after API is healthy |
| Job queue producer (`enqueue_process`, `enqueue_export`) | `api` | Writes `processing_jobs` rows in the same transaction as document/export creation |
| Job claiming, leases, retries, stale recovery, processing loop | `worker` | Uses `FOR UPDATE SKIP LOCKED`, 30-minute lease, 3 attempts, 60-second recovery sweep |
| OCR local tooling (`pdftotext`/Poppler, Tesseract) | `worker` | Installed in the backend image; not a third-party API |
| Deterministic extraction rules, validation, duplicate scoring, CSV generation | `papertrail-core`, used by `worker` (and validation endpoints in `api`) | Internal logic; stays in backend even after middleware split |
| Middleware client adapter (target) | `worker` (and possibly `api` for synchronous actions) | Calls Java pre-process, LLM gateway, LoRA service; holds only middleware service token/URL, not provider API keys |
| File storage adapter | `api` and `worker` | Shared private storage; local volume or Vercel Blob |
| `PAPERTRAIL_*` config, secrets, structured logs, metrics | `api` and `worker` | Config loaded from environment; no secrets baked into images |
| Seed/demo fixtures | Not in production | `seed` binary exists in the same image for local/demo use |

### 4.4 Target processing flow with middleware

```
Upload (web → api)
  → api validates auth/workspace, magic bytes, PDF trailer, batch limits
  → api stores files privately + creates document rows + enqueues process_document job
  → worker claims job
      1. Java pre-processing API (middleware) — segregate/route files BEFORE OCR
      2. OCR (worker-local Poppler/Tesseract)
      3. Deterministic extraction (backend) / LLM extraction via middleware gateway
      4. Validation + duplicate detection (backend core)
      5. LoRA post-processing API (middleware) — segregation suggestions AFTER processing
  → worker stores fields, evidence, validation results, duplicate candidates, audit metadata
  → review queue / UI shows results and provider/model/adapter versions
  → human review → approval → export job → private CSV artifact
```

Any middleware output is stored as evidence/suggestions with provenance; it never bypasses backend validation, approval blockers, workspace scoping or audit history.

### 4.5 Backend configuration additions for middleware (proposed)

Not yet implemented in `config.rs`; these would be added when the middleware clients are introduced:

- `MIDDLEWARE_BASE_URL` — private network URL of the middleware gateway (Java service may have its own `MIDDLEWARE_JAVA_URL`).
- `MIDDLEWARE_SERVICE_TOKEN` (or mTLS certs) — service-to-service auth; never exposed to the frontend.
- Per-call timeouts/retry budgets aligned with job retries (pre-processing before OCR, LLM extraction, LoRA post-processing after validation).
- Provider/route selection flags owned by middleware; the backend records the returned provider/model/adapter version in extraction runs/audit metadata.
- In the target split, provider keys such as `OPENAI_API_KEY` move out of backend deployment secrets into middleware; the backend keeps `PAPERTRAIL_SIGNING_SECRET` for its own signed file URLs and DB credentials.

---

## 5. Failure and trust boundaries

| Boundary | Rule |
| --- | --- |
| Frontend → Backend | Browser has only the session cookie; no provider keys, no middleware URL. All middleware results reach the UI only through backend DTOs. |
| Backend → Middleware | Authenticated service call (token/mTLS), private network, timeout/retry/circuit-breaker; backend never assumes middleware success means a valid document. |
| Middleware → External LLM providers | Only middleware holds provider credentials; request payloads are minimized (text/fields needed for the task), and responses are schema-validated before being stored. |
| Middleware → Backend data | Middleware does not connect to PostgreSQL and does not write files. Only the backend persists documents, fields, evidence, audit and review state. |
| Java pre-processing unavailable | Job fails as retryable with backoff; no unvalidated document is auto-accepted. |
| LLM extraction timeout/invalid JSON | Retry/fallback per policy; if still unavailable, deterministic extraction or a review-required state is used, preserving evidence/uncertainty. |
| LoRA post-processing unavailable | Extraction/validation still completes; default/manual routing is used and the missing post-processing is recorded; no data loss. |
| Self-hosted training | Runs only in middleware on company-approved datasets; adapters/models are versioned and rolled out gradually; training jobs are not reachable from the public internet. |
| Human edits/audit | Unchanged from current backend guarantees: corrections require notes, immutable correction history, human-modified values preserved across re-extraction, append-only audit events. |

---

## 6. Deployment topology after the split

| Layer | Containers / services | Where it runs |
| --- | --- | --- |
| Frontend | `web` | Same Compose stack, behind Coolify/TLS proxy |
| Backend | `db`, `api`, `worker` + `pgdata` / `files` volumes | Same Compose stack on the VPS; DB/API internal only |
| Middleware | `middleware-java-preprocess`, `middleware-gateway` (LLM/LoRA adapters), optional `middleware-inference`, offline `middleware-trainer`, model artifact storage | Separate private deployment (separate Compose/project, separate host or GPU VPS); reachable from backend over private network/VPN. If Java/LLM calls are external SaaS, gateway is the only middleware component calling out over HTTPS. |

The earlier production `docker-compose.prod.yml` remains the backend + frontend stack: `db`, `api`, `worker`, `web`. Middleware is intentionally **not** added to that file by default so that:

- middleware can scale or move to GPU hardware independently;
- backend images do not contain provider secrets or model weights;
- third-party API or model outages are isolated behind the middleware boundary;
- self-hosted training jobs never compete with API/worker containers on the same host.

When self-hosting middleware, add a separate compose file (for example `docker-compose.middleware.yml`) on the middleware host with the Java service, gateway, inference and offline trainer, and wire the backend's `MIDDLEWARE_BASE_URL` to it over a private network.

---

## 7. Current state vs target state

| Capability | Current repository | Target three-layer design |
| --- | --- | --- |
| Frontend | Next.js app calling backend only | Unchanged; same boundary |
| Java pre-processing segregation | Not present | Middleware Java API called by worker before OCR |
| LLM extraction | Deterministic extractor + optional OpenAI-compatible call inside `providers.rs` | Middleware LLM gateway supporting OpenAI, Anthropic and self-hosted endpoints; deterministic extractor remains backend fallback |
| Anthropic support | Not present | Provider adapter in middleware |
| LoRA post-processing segregation | Not present | Middleware LoRA inference after validation; advisory labels stored as evidence |
| Self-hosted training on company data | Not present | Middleware-only training pipeline + versioned adapters and inference |
| Provider secrets | Backend env (`OPENAI_API_KEY`) | Middleware env only |
| Backend containers | `db`, `api`, `worker` (plus frontend `web`) | Same containers; worker gains a middleware client |
| System of record | PostgreSQL + private files in backend | Unchanged |

### Suggested phased implementation

1. **Phase 1 — Define the middleware contract:** write the request/response schemas and a backend `MiddlewareClient` with timeouts, service auth, error mapping and provenance fields. Keep deterministic extraction as default. No provider keys move yet.
2. **Phase 2 — Java pre-processing API:** deploy the Java service, call it as the first step of `process_document`, add retry/failure states and tests for routing/quarantine behavior, and keep existing upload validation authoritative.
3. **Phase 3 — LLM gateway:** introduce the middleware gateway, move OpenAI-compatible calls and keys out of the backend, add Anthropic and self-hosted provider routing, and record provider/model versions in extraction runs/audit metadata.
4. **Phase 4 — LoRA post-processing:** serve the adapted model in middleware, integrate in shadow mode (suggestions recorded, not acted on), evaluate on reviewed documents, then enable routing suggestions with fallback/manual review.
5. **Phase 5 — Self-hosted training loop:** build the offline training/eval pipeline on company-approved data, add adapter registry/versioning/rollback, and optionally switch workspaces to self-hosted-only mode.

### Open questions to confirm

- What exact segregation does the Java API perform (document-type routing, batch splitting, department/folder assignment, quarantine rules), and which of those duplicate or extend the backend's existing upload validation?
- What labels/routes should the LoRA post-processor predict, and who defines the routing rules in the backend?
- Which LLM provider(s) are in scope first (OpenAI-compatible, Anthropic, or self-hosted), and what fallback policy is acceptable when a provider is unavailable?
- Where will self-hosted inference/training run (GPU host, VPS, managed GPU), and what company-data consent/retention rules apply to training datasets?
- Should middleware be shared across workspaces or isolated per tenant/region?
