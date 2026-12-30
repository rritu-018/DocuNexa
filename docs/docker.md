# Backend Dockerization — Implementation Guide

This document explains how the DocuNexa backend is containerised, which containers make up the production stack, and how to build and run them.

> Status: `deploy/docker-compose.prod.yml` has been validated with `docker compose config`. No live Hostinger deployment was performed as part of writing this guide.

---

## 1. What is in the repository

| File | Purpose |
| --- | --- |
| `backend/Dockerfile` | Multi-stage image containing the `api`, `worker` and `seed` binaries plus OCR dependencies. |
| `frontend/Dockerfile` | Multi-stage Next.js standalone image (not a backend container, but part of the same stack). |
| `docker-compose.yml` | Local development/reference stack (builds from source, development env defaults). |
| `deploy/docker-compose.prod.yml` | Production stack: internal PostgreSQL, API, worker and web, with production defaults and healthchecks. |
| `.github/workflows/ci.yml` | Existing CI (fmt, clippy, tests, lint, typecheck, build). |
| `.github/workflows/deploy.yml` | Optional automated deployment workflow (builds images to GHCR, triggers Coolify and/or SSH deploy). |

The backend is a Cargo workspace with two crates:

- `docunexa-core` — models, parsing, validation, duplicate scoring, CSV rules.
- `docunexa-server` — Axum API, SQLx persistence, auth, storage, providers, worker, seed tool; builds the `api`, `worker` and `seed` binaries.

---

## 2. Target container architecture

```
                    Internet (HTTPS)
                          │
                          ▼
              Reverse proxy (Coolify/Traefik or Caddy)
                          │
                          ▼
   ┌──────────────────────────────────────────────────────────┐
   │ Docker host (Hostinger VPS)                              │
   │                                                          │
   │  web (Next.js standalone :3000)                          │
   │    │  server components + /api/* rewrite to api:8080     │
   │    ▼                                                     │
   │  api (Rust/Axum :8080, internal only)                    │
   │    ├── PostgreSQL (postgres:16-alpine :5432, internal)   │
   │    └── private files volume (/data/documents)            │
   │  worker (same Rust image, /usr/local/bin/worker)         │
   │    ├── PostgreSQL (jobs, documents)                      │
   │    └── same private files volume                          │
   └──────────────────────────────────────────────────────────┘
```

### Containers

| Container | Image / build | Command | Published | Healthcheck | Persistent data |
| --- | --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | default | No (compose network only) | `pg_isready -U ... -d ...` | Named volume `pgdata` |
| `api` | Built from `backend/Dockerfile` | `/usr/local/bin/api` | No (internal `:8080`) | `GET /health/ready` | Named volume `files` mounted at `/data/documents` |
| `worker` | Same image as `api` | `/usr/local/bin/worker` | No | Disabled (see below) | Same `files` volume |
| `web` | Built from `frontend/Dockerfile` | `node server.js` | `127.0.0.1:3000` on the host, proxied by TLS terminator | `GET /` on `:3000` | None |

Notes:

- **One backend image, three binaries.** `api`, `worker` and `seed` live in the same image because they share config parsing, DB, storage and domain code, and the worker needs Poppler + Tesseract. Build once, run as different commands.
- **The API is not exposed publicly.** The browser talks to `web` only; Next.js server components call `DOCUNEXA_API_URL=http://api:8080` internally, and browser `/api/*` requests are rewritten to `http://api:8080` by the build-time Next.js rewrite. Keeping everything on one origin means session cookies (`HttpOnly`, `SameSite=Lax`, `Secure`) work without cross-site CORS.
- **Worker healthcheck is disabled in production Compose.** The runtime image's baked-in healthcheck calls the API's `/health/ready` on `:8080`, but the worker starts no HTTP server. Leaving it enabled makes the worker show as permanently `unhealthy`. Liveness for the worker currently comes from the container restart policy, logs and queue metrics; there is no heartbeat (documented limitation).
- **`seed` is intentionally not in production Compose.** It is a local/demo utility. Production user creation uses the normal signup flow; demo seeding against production requires a non-demo `SEED_PASSWORD` and is not part of this stack.

---

## 3. How the backend image is built

`backend/Dockerfile`:

1. **Builder stage (`rust:1-bookworm`)** — copies `Cargo.toml`, `Cargo.lock`, `crates/` and `migrations/`; runs `cargo build --release --locked -p docunexa-server --bins`.
2. **Runtime stage (`debian:bookworm-slim`)** — installs `ca-certificates`, `curl`, `poppler-utils`, `tesseract-ocr`, `libheif-examples` (used by OCR at runtime), creates non-root user `docunexa` (UID/GID `1001`), creates `/data/documents` owned by that user, copies the three binaries.
3. Sets defaults `DOCUNEXA_BIND=0.0.0.0:8080`, `DOCUNEXA_STORAGE_ROOT=/data/documents`, `DOCUNEXA_ENV=development` (overridden to `production` by Compose), exposes `8080`, runs as `docunexa`, default command `/usr/local/bin/api`.

Build the backend image directly (same command CI/deploy uses):

```bash
docker build -t docunexa-backend:local ./backend
```

Production config is **only** supplied through environment variables/secrets at runtime. No secrets are baked into the image. The frontend image is different: `DOCUNEXA_API_PROXY_URL` is a build argument because Next.js bakes rewrites into the standalone build. In the Compose stack it must be `http://api:8080` (already the default in the Dockerfile and set explicitly in `deploy/docker-compose.prod.yml`).

Optional image-size/security improvements (not required for first deployment):

- Pin base images by digest (`rust:1-bookworm@sha256:...`, `postgres:16-alpine@sha256:...`).
- Install only the Tesseract language packs you need instead of the default `tesseract-ocr` set.
- Add a registry/cache in CI (already used by `.github/workflows/deploy.yml` via `type=gha`).
- Consider removing the baked-in `HEALTHCHECK` from the Dockerfile and defining healthchecks per service in Compose (the production file already overrides/disables it per service).

---

## 4. Environment configuration

Copy the values below into `.env.production` for a standalone VPS, or into Coolify's environment/secrets UI. `.env.production` is ignored by `.gitignore` — never commit it.

```dotenv
# Database credentials (use hex to avoid URL-encoding issues in DATABASE_URL)
POSTGRES_USER=docunexa
POSTGRES_PASSWORD=<output of: openssl rand -hex 24>
POSTGRES_DB=docunexa

# Public URL of the web origin, no trailing slash
DOCUNEXA_PUBLIC_ORIGIN=https://app.example.com

# 32+ random characters; signs private file URLs
DOCUNEXA_SIGNING_SECRET=<output of: openssl rand -base64 48>

# Extraction provider: deterministic (default), auto, or openai
DOCUNEXA_PROVIDER=deterministic
# OPENAI_API_KEY=...
# OPENAI_BASE_URL=https://api.openai.com/v1
# OPENAI_MODEL=gpt-4o-mini

# Demo endpoint (leave false in production unless you want public demo workspaces)
DOCUNEXA_DEMO_ENABLED=false

# Optional bearer token for /metrics
# DOCUNEXA_METRICS_TOKEN=<random token>

# Optional private storage via Vercel Blob instead of local volume
# DOCUNEXA_STORAGE_BACKEND=vercel-blob
# BLOB_READ_WRITE_TOKEN=...

# Or a private Supabase Storage bucket
# DOCUNEXA_STORAGE_BACKEND=supabase
# SUPABASE_URL=https://your-project-ref.supabase.co
# SUPABASE_SECRET_KEY=...

# Use Supabase or another managed PostgreSQL instead of the bundled db.
# The bundled db still starts, so keep POSTGRES_PASSWORD set.
# DOCUNEXA_DATABASE_URL=postgres://...?sslmode=require
```

Important production invariants enforced in `backend/crates/docunexa-server/src/config.rs`:

| Variable | Production behaviour |
| --- | --- |
| `DOCUNEXA_ENV=production` | Enables production checks and JSON log defaults. Set by Compose. |
| `DOCUNEXA_SIGNING_SECRET` | Required, at least 32 characters. Example values starting with `replace-with` are refused. |
| `DOCUNEXA_COOKIE_SECURE` | Must be `true`; Compose sets this. |
| `DATABASE_URL` | Built by Compose from `POSTGRES_*`; if your password contains characters such as `@ : / # ? %`, URL-encode it or use a hex password. |
| `DOCUNEXA_PUBLIC_ORIGIN` | Used for origin/CSRF checks; must be the exact HTTPS origin users visit. |
| `DOCUNEXA_DEV_EXPOSE_RESET_TOKEN` | Forced off in production. There is no outbound email integration, so the forgot-password flow cannot deliver tokens in production yet. |
| `DOCUNEXA_EXTRA_ORIGINS` | Optional comma-separated extra origins allowed for credentialed requests. |

Other supported variables (`DOCUNEXA_MAX_UPLOAD_MB`, `DOCUNEXA_MAX_FILES_PER_UPLOAD`, `DOCUNEXA_WORKER_CONCURRENCY`, `DOCUNEXA_LOG_FORMAT`, `RUST_LOG`, etc.) are wired in `deploy/docker-compose.prod.yml` with sensible defaults.

---

## 5. Build and run (production Compose)

From the repository root on the server (or locally for verification):

```bash
# 1. Create secrets file (never commit it)
cp /dev/null .env.production
cat > .env.production <<'EOF'
POSTGRES_USER=docunexa
POSTGRES_PASSWORD=replace-with-openssl-rand-hex-24
POSTGRES_DB=docunexa
DOCUNEXA_PUBLIC_ORIGIN=https://app.example.com
DOCUNEXA_SIGNING_SECRET=replace-with-openssl-rand-base64-48
DOCUNEXA_PROVIDER=deterministic
DOCUNEXA_DEMO_ENABLED=false
EOF
chmod 600 .env.production

# 2. Validate the resolved configuration
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml config

# 3. Build and start
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml up -d --build

# 4. Check status and logs
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml ps
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml logs -f api worker
```

Verify from the host:

```bash
# Web is on loopback until a reverse proxy is in front of it
curl -fsS http://127.0.0.1:3000/ >/dev/null && echo "web ok"

# API readiness (from inside the compose network)
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml \
  exec api curl -fsS http://127.0.0.1:8080/health/ready

# Unauthenticated API request should return a JSON 401, not HTML
curl -i http://127.0.0.1:3000/api/v1/auth/me
```

Then put HTTPS in front of `web:3000` (Coolify's proxy, or host Caddy/Nginx) and open `https://app.example.com/signup` to create the first account/workspace.

### Startup order and migrations

- `db` waits for `pg_isready`.
- `api` starts after `db` is healthy; `api` runs SQLx migrations on boot (`db::migrate`) before serving.
- `worker` starts after both `db` and `api` are healthy, so migrations have normally completed before it starts. The worker also calls `db::migrate` on boot; SQLx's migration table/locking makes this safe, but the ordering avoids unnecessary contention.
- Migrations are forward-only. Take a database backup before every upgrade and avoid rolling back application code across an incompatible migration.

### Storage and permissions

- The named volume `files` is mounted at `/data/documents` in both `api` and `worker` and is shared by both.
- On first creation, Docker copies ownership from the image (`docunexa:docunexa`, UID/GID `1001`) into the named volume. If you replace it with a host bind mount, run `chown -R 1001:1001 /path/on/host` first or the non-root process cannot write uploads/exports.
- Local storage is not encrypted at rest by the application. Use an encrypted VPS disk and back up the volume; alternatively set `DOCUNEXA_STORAGE_BACKEND=vercel-blob` with `BLOB_READ_WRITE_TOKEN` to store private objects in Vercel Blob.
- Uploads and generated exports both live on this volume, so back up PostgreSQL and the files volume as a pair.

---

## 6. Networking and HTTPS

- Only `web` should be reachable from the internet, through a TLS-terminating reverse proxy on ports 80/443.
- `api` (`8080`) and `db` (`5432`) are `expose`-only in Compose — no host port mapping. Do not publish them.
- Because the frontend proxies `/api/*` internally, users need only one hostname (`https://app.example.com`). TLS terminates at the proxy; the proxy talks HTTP to `web:3000`.
- Set `DOCUNEXA_PUBLIC_ORIGIN` to that exact HTTPS origin (no trailing slash, no `www` mismatch). Origin/CSRF checks compare against it.
- If you later split the API onto its own hostname, you must configure CORS/origins and cookie domain accordingly; the default single-origin setup avoids that complexity.

---

## 7. Security hardening checklist

- [ ] `DOCUNEXA_ENV=production`, secure cookies enabled (enforced), strong `DOCUNEXA_SIGNING_SECRET`, strong database password.
- [ ] No `POSTGRES_PORT` or API `8080` published to the host.
- [ ] `.env.production` is `chmod 600`, owned by the deploy user, and not committed.
- [ ] Firewall allows only SSH (key-only), 80 and 443; restrict the Coolify dashboard port (`8000`) to your IP or tunnel it over SSH.
- [ ] HTTPS with a valid certificate; HTTP redirects to HTTPS at the proxy.
- [ ] `DOCUNEXA_DEMO_ENABLED=false` unless you deliberately want public demo workspaces.
- [ ] Protect `/metrics` with `DOCUNEXA_METRICS_TOKEN` if you expose or scrape it outside the host.
- [ ] OS updates and container image updates are applied regularly.
- [ ] Database and files backups run on a schedule and have been restore-tested.
- [ ] SSH password login disabled; root login restricted to keys or disabled.

---

## 8. Observability

- `GET /health` — process liveness (JSON, version, uptime).
- `GET /health/ready` — checks PostgreSQL and the storage objects directory; returns `503` when degraded. Used by the Compose API healthcheck.
- `GET /metrics` — bearer token via `DOCUNEXA_METRICS_TOKEN`, 404 in production until it is set; includes queue depth and running jobs. The job, OCR, AI and export counters belong to the worker process, which has no endpoint, so the API reports them as 0. Since the API is internal-only, scrape it from the compose network (or publish it behind the proxy only if protected).
- Logs use JSON (`DOCUNEXA_LOG_FORMAT=json`) in production; Docker rotates them with `max-size: 10m`, `max-file: 3`.
- Worker liveness: watch container status/logs and the `/metrics` queue gauges. A crashed worker container is restarted by `restart: unless-stopped`; jobs left in `running` after a crash are reclaimed by the stale-lease recovery after the 30-minute lease, so expect a delay rather than instant failover.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `api` is `unhealthy`, `/health/ready` returns 503 | DB not reachable or storage directory missing/unwritable | Check `db` health and `docker compose logs db api`; verify the `files` volume and UID 1001 ownership. |
| `api` won't start, config error about signing secret / secure cookies | `DOCUNEXA_ENV=production` with weak/missing secret, or `DOCUNEXA_COOKIE_SECURE=false` | Provide a 32+ character `DOCUNEXA_SIGNING_SECRET`; keep secure cookies enabled and use HTTPS. |
| Login succeeds but cookie is not stored | Visiting via `http://` or wrong hostname | Use the exact HTTPS `DOCUNEXA_PUBLIC_ORIGIN`. |
| Upload rejected with `413` | Batch exceeds body limit | Increase `DOCUNEXA_MAX_UPLOAD_MB` / lower batch size; restart. |
| `worker` shows `unhealthy` in a custom compose file | Container uses the API image healthcheck on `:8080` | Disable the healthcheck for the worker service (already done in `deploy/docker-compose.prod.yml`). |
| Worker never processes jobs | Worker not running or cannot see DB/files | Check worker logs; confirm both `api` and `worker` mount the same `files` volume and `DATABASE_URL`. |
| OCR failures / missing `tesseract` or `pdftotext` | Custom image missing runtime packages | Build from the repository `backend/Dockerfile` rather than a slim base. |
| Forgot-password gives no email | Expected limitation — no email provider is integrated | Use an admin-assisted reset for now or connect an email provider before relying on self-service resets. |

---

## 10. Honest limitations

- This remains a reference implementation; the Docker setup does not make it production-certified.
- Local filesystem storage is not encrypted by the app; use encrypted disks or the Vercel Blob backend.
- There is no distributed rate limiting (per-process only), no S3 backend, no virus scanner, no email delivery, and no worker heartbeat.
- The worker is a singleton-by-design for this guide (concurrency 2 inside one container). Running multiple worker replicas is supported by the `FOR UPDATE SKIP LOCKED` job claiming, provided they share the DB and the files storage.
- Docker Compose on a single VPS is a single point of failure; for higher availability you would move PostgreSQL to a managed service, put object storage behind the `Storage` trait, and run API/web on more than one host.

---

## 11. Quick reference

```bash
# Validate
POSTGRES_PASSWORD=x DOCUNEXA_SIGNING_SECRET=$(printf 'x%.0s' {1..40}) \
  DOCUNEXA_PUBLIC_ORIGIN=https://app.example.com \
  docker compose -f deploy/docker-compose.prod.yml config

# Build only
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml build

# Start/update
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml up -d --build

# Logs / status
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml ps
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml logs -f --tail=100

# Stop (keeps volumes)
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml down

# Database backup
docker compose --env-file .env.production -f deploy/docker-compose.prod.yml \
  exec -T db pg_dump -U "${POSTGRES_USER:-docunexa}" -d "${POSTGRES_DB:-docunexa}" | gzip > docunexa-db-$(date +%F).sql.gz

# Files backup (adjust volume/project name if you changed `name:`)
docker run --rm -v docunexa_files:/data:ro -v "$PWD":/backup alpine \
  tar czf /backup/docunexa-files-$(date +%F).tar.gz -C /data .
```
