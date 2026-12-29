# Deployment Plan — Hostinger VPS + Coolify (Recommended)

This plan deploys DocuNexa (Next.js web, Rust/Axum API, Rust worker, PostgreSQL 16) to a single Hostinger VPS using Docker Compose, with **Coolify** as the deployment control panel and TLS proxy. Coolify is chosen because this repository is already a multi-container Compose stack with a background worker and a database, which PaaS-style static/serverless hosts cannot run as-is.

> About the requested combination: the phrase "Hostinger and WordCell" did not match a standard product combination, so this plan pairs **Hostinger VPS + Coolify** (self-hosted PaaS that runs the existing Docker Compose stack and terminates HTTPS). If "WordCell" meant another panel (or Cloudflare in front of the host), see [Section 13](#13-alternatives) — the same stack applies and Cloudflare DNS can be added without changes.

Related files:
- Container implementation details: [`docker.md`](docker.md)
- Production stack: [`deploy/docker-compose.prod.yml`](../deploy/docker-compose.prod.yml)
- Automated deploy workflow: [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)

> This is the original plan, with everything on one server. The live site uses a different setup: the website on Vercel, and the backend from [`deploy/docker-compose.vps.yml`](../deploy/docker-compose.vps.yml) on the VPS.
>
> Status: the production Compose file was validated locally with `docker compose config`, and the deploy workflow YAML parses. The Hostinger/Coolify steps below have not been executed against a live account in this environment.

---

## 1. Chosen topology

```
User browser
   │ HTTPS https://app.example.com
   ▼
Hostinger VPS (Ubuntu 24.04 LTS)
   Coolify + Traefik (ports 80/443, Let's Encrypt)
   │
   ├── web       (Next.js standalone, :3000, internal)
   ├── api       (Rust/Axum, :8080, internal only)
   ├── worker    (same Rust image, background jobs, internal only)
   ├── db        (postgres:16-alpine, internal only)
   ├── volume pgdata  → PostgreSQL data
   └── volume files   → private uploads + export files (/data/documents)
```

- One public hostname (`app.example.com`) routes to `web`.
- Browser `/api/*` requests go through Next.js's built-in rewrite to `api:8080`; users never reach the API or database directly.
- Worker shares the backend image and the `files` volume with the API.
- TLS, routing and deployments are managed by Coolify.

### Recommended VPS size

| Use | Suggestion |
| --- | --- |
| Minimum for evaluation | 2 vCPU / 4 GB RAM (KVM 1 class) **with 2 GB swap**, building on the VPS |
| Recommended | 2 vCPU / 8 GB RAM / 100 GB NVMe (KVM 2 class). Rust release build + Next.js build are memory-hungry; OCR is CPU-bound at runtime. |
| Disk | 50 GB+; uploads and exports accumulate on the `files` volume. Add off-host backups immediately. |

If you use the GitHub Actions workflow to publish images to GHCR and let the VPS pull them, builds happen on GitHub runners instead of the VPS and the smaller plan becomes more comfortable.

---

## 2. Containers to create and why

The production Compose file defines four long-running services. No separate Dockerfile changes are needed for the first deployment.

| Service | Built from | Role | Exposed |
| --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | Primary database; jobs, documents, audit history | Internal only |
| `api` | `backend/Dockerfile` (binary `api`) | `/api/v1/*`, auth, uploads, review, exports; runs migrations at boot | Internal `:8080` |
| `worker` | Same backend image (binary `worker`) | Claims `processing_jobs`, runs OCR → extraction → validation → duplicate detection; generates export files; removes expired sessions, links and demo workspaces every hour | Not exposed; no HTTP |
| `web` | `frontend/Dockerfile` | Next.js server components + browser UI + `/api` proxy rewrite | `:3000`, behind Coolify's proxy |

Why the backend image is shared: `api`, `worker` and the optional `seed` tool are separate binaries in `docunexa-server`, and the worker needs the same OCR packages (`poppler-utils`, `tesseract-ocr`, `libheif-examples`). Building once and overriding the command keeps versions and dependencies aligned. The worker's Compose healthcheck is disabled because the image's default check targets the API port.

> `seed` is not part of the production stack. It creates fictional demo data and is meant for local development. Create real accounts through the signup flow.

---

## 3. Phase 0 — Prerequisites

- [ ] Hostinger account with a VPS (Ubuntu 24.04 LTS template is fine; a Coolify template also works if offered).
- [ ] Domain name, e.g. `app.example.com`, with access to DNS records.
- [ ] SSH key generated locally (`ssh-keygen -t ed25519`), public key added to the VPS in Hostinger's panel.
- [ ] GitHub repository admin access (to configure secrets, and to connect Coolify to the repo).
- [ ] Values prepared for production env vars (see [Section 5](#5-phase-3--secrets-and-environment-variables)).
- [ ] Optional: sample test PDF/image to verify OCR processing end to end.

Generate secrets locally (do not paste them into chat or commit them):

```bash
openssl rand -base64 48   # DOCUNEXA_SIGNING_SECRET
openssl rand -hex 24      # POSTGRES_PASSWORD (hex avoids URL-encoding issues in DATABASE_URL)
```

---

## 4. Phase 1 — VPS provisioning and hardening

1. **Create the VPS** in Hostinger hPanel → VPS → choose Ubuntu 24.04 LTS (or Coolify template). Add your SSH public key during creation if available.
2. **Point DNS**: create an `A` record for `app.example.com` → VPS IPv4 address (and `AAAA` if the VPS has IPv6). A `www` CNAME or separate A record is optional; only the hostname in `DOCUNEXA_PUBLIC_ORIGIN` is required. Wait for DNS propagation before requesting certificates.
3. **Connect and update**:

   ```bash
   ssh root@<VPS_IP>

   apt update && apt upgrade -y
   apt install -y ufw fail2ban unattended-upgrades curl git
   ```

4. **Create a 2 GB swap file** (especially on 4 GB RAM plans):

   ```bash
   fallocate -l 2G /swapfile
   chmod 600 /swapfile
   mkswap /swapfile
   swapon /swapfile
   echo '/swapfile none swap sw 0 0' >> /etc/fstab
   ```

5. **Firewall** — allow SSH, HTTP and HTTPS; restrict the Coolify dashboard port:

   ```bash
   ufw allow OpenSSH
   ufw allow 80/tcp
   ufw allow 443/tcp
   # Only if you access Coolify directly on :8000 (prefer SSH tunnel or IP allowlist):
   # ufw allow from <YOUR_IP> to any port 8000 proto tcp
   ufw enable
   ufw status
   ```

   Enable automatic security updates: `dpkg-reconfigure -plow unattended-upgrades`.

6. **SSH hardening** (optional but recommended): add your key to `~/.ssh/authorized_keys` for a non-root sudo user, test login, then in `/etc/ssh/sshd_config` set `PasswordAuthentication no` and `PermitRootLogin prohibit-password`, and restart sshd(`systemctl restart ssh`). Enable `fail2ban`.

---

## 5. Phase 2 — Secrets and environment variables

These are the production variables the stack needs (see `deploy/docker-compose.prod.yml` for defaults):

| Variable | Required | Production value / notes |
| --- | --- | --- |
| `POSTGRES_USER` | No | Default `docunexa`. |
| `POSTGRES_PASSWORD` | **Yes** | Long random value; use hex or URL-encode if it contains `@ : / # ? %`. Used by both `db` and `DATABASE_URL`. |
| `POSTGRES_DB` | No | Default `docunexa`. |
| `DOCUNEXA_PUBLIC_ORIGIN` | **Yes** | Exact HTTPS web origin, e.g. `https://app.example.com` (no trailing slash). Used for CSRF/origin checks. |
| `DOCUNEXA_SIGNING_SECRET` | **Yes** | 32+ random characters. Signs private file URLs. Rotating it invalidates outstanding file links. |
| `DOCUNEXA_PROVIDER` | No | `deterministic` (default), `auto`, or `openai`. |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | Only for AI provider | Needed when provider is `openai`, or optionally with `auto`. |
| `DOCUNEXA_DEMO_ENABLED` | No | Defaults to `false` in production Compose. Leave off on public hosts. |
| `DOCUNEXA_STORAGE_BACKEND` | No | `local` (named volume), `vercel-blob` with `BLOB_READ_WRITE_TOKEN`, or `supabase` with `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. |
| `DOCUNEXA_DATABASE_URL` | No | Overrides the bundled `db`, for example with Supabase. The `db` container still starts, unused, so `POSTGRES_PASSWORD` is still needed. |
| `DOCUNEXA_METRICS_TOKEN` | No | Bearer token for `/metrics`. In production `/metrics` answers 404 until this is set. |
| `DOCUNEXA_WORKER_CONCURRENCY` | No | Default `2`; clamp 1–16. |
| `DOCUNEXA_MAX_UPLOAD_MB`, `DOCUNEXA_MAX_FILES_PER_UPLOAD` | No | Defaults 15 MB and 10 files. |
| `DOCUNEXA_EXTRA_ORIGINS` | No | Only if you add another allowed origin. |

Store these as **Coolify environment variables / secrets** on the compose resource. Coolify injects them into the Compose interpolation. Do not put them in the Git repo.

A few enforced behaviours:
- `DOCUNEXA_ENV=production` and `DOCUNEXA_COOKIE_SECURE=true` are hardcoded in `deploy/docker-compose.prod.yml`.
- `DOCUNEXA_DEV_EXPOSE_RESET_TOKEN` is forced off in production. There is no email delivery integration, so the forgot-password flow cannot send reset links in production yet — resolve that before launch if self-service resets are required.
- `DOCUNEXA_DEMO_ENABLED=false` keeps the public demo endpoint off.

---

## 6. Phase 3 — Install Coolify and deploy

Coolify is a self-hosted PaaS that runs Docker Compose resources, injects Traefik labels for routing, obtains Let's Encrypt certificates and tracks deployments.

### 6.1 Install Coolify on the VPS

```bash
ssh root@<VPS_IP>
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash
```

(Confirm the current official install command against Coolify's documentation before running.) The installer sets up Docker, Coolify and its proxy.

Open the dashboard at `http://<VPS_IP>:8000` (prefer an SSH tunnel: `ssh -L 8000:127.0.0.1:8000 root@<VPS_IP>`, then open `http://127.0.0.1:8000`), create the admin account, and verify `localhost` appears as a server. Once Coolify is working, close port `8000` to the public internet if you opened it.

### 6.2 Create the resource

1. In Coolify: **Projects → New Project → Production**.
2. **Add Resource → Docker Compose** (or "Public/Private Repository" → Compose).
3. Connect GitHub and select this repository, branch `main`, and compose file path `deploy/docker-compose.prod.yml`.
4. Add the environment variables from Section 5 (mark secrets as secret).
5. Under **Domains / Network**, assign `https://app.example.com` to the **`web`** service, container port `3000`. Do not assign a public domain to `db`, `api` or `worker`.
6. Enable **Automatic Deployment** (webhook) or copy the **Deploy Webhook URL** for the GitHub Actions workflow.
7. Click **Deploy** and watch the build logs.

Build options:

- **Default: Coolify builds from the repo.** Coolify runs the Docker builds for `backend/Dockerfile` and `frontend/Dockerfile` on the VPS. This is the simplest path; it needs the RAM/swap from Section 1.
- **Prebuilt GHCR images (faster, lighter VPS):** the deploy workflow builds and pushes `ghcr.io/<owner>/<repo>-api` and `ghcr.io/<owner>/<repo>-web`. To use them, set `DOCUNEXA_BACKEND_IMAGE` and `DOCUNEXA_WEB_IMAGE` in Coolify to those image references (with a tag such as `:latest` or a commit SHA), add GHCR as a registry in Coolify if the packages are private, and configure the deployment to pull the new image before `up` (or pin the commit SHA tag). Note that the first Compose build also produces local `docunexa-backend:local` / `docunexa-web:local` images — image env vars override those names.

### 6.3 First-run verification

```bash
# From your workstation, after DNS + certificate issuance
curl -I https://app.example.com
curl -i https://app.example.com/api/v1/auth/me    # expect JSON 401, not HTML
```

In the browser:
- [ ] Open `https://app.example.com/signup`, create an account and workspace.
- [ ] Load `/app` and confirm the dashboard renders.
- [ ] Upload a valid PDF or receipt image in `/app/documents/upload`.
- [ ] Confirm the document moves from queued/processing to processed; check worker logs in Coolify if not.
- [ ] Open the document, correct a field (note required), approve it.
- [ ] Create an export in `/app/exports`, download it, and confirm only approved records are included by default.
- [ ] Open `/app/activity` and confirm audit entries exist.
- [ ] Confirm `/login` redirects to `/app` when already signed in.
- [ ] Upload an invalid file (e.g. a renamed `.txt`) and confirm it is rejected.

In Coolify/host checks:
- [ ] Ports `5432` and `8080` are not reachable from the internet.
- [ ] Both `api` and `worker` report running after a VPS reboot (Docker restart policies).
- [ ] `pgdata` and `files` volumes exist and persist across a container recreation.

---

## 7. Phase 4 — Automated deployment workflow

`.github/workflows/deploy.yml` implements:

```
push/PR → CI workflow (.github/workflows/ci.yml) passes on main
        → Deploy Production workflow (workflow_run)
            ├── build-and-push: backend + frontend images → GHCR (sha + latest tags)
            ├── deploy-coolify: GET COOLIFY_WEBHOOK_URL (if secret set)
            └── deploy-ssh: pull SHA-tagged images and restart Compose (if SSH secrets set)
```

Why `workflow_run`: deployment waits for the existing CI workflow (format, clippy, tests, lint, typecheck, build) to succeed on `main`, so a red build is never deployed. `concurrency: production-deploy` prevents overlapping deployments.

### Configure GitHub secrets (Repository → Settings → Secrets and variables → Actions)

For the Coolify path:

| Secret | Value |
| --- | --- |
| `COOLIFY_WEBHOOK_URL` | The Deploy Webhook URL from the Coolify resource. With only this set, deploys trigger Coolify on every green `main` push. |

For the plain-VPS/SSh path (Section 9):

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | VPS IP or hostname |
| `DEPLOY_USER` | SSH user (e.g. `deploy`) |
| `DEPLOY_SSH_KEY` | Private key whose public key is in the server user's `authorized_keys` |
| `DEPLOY_PATH` | Directory on server containing the repo/compose file and `.env.production` |
| `DEPLOY_KNOWN_HOSTS` | Optional `ssh-keyscan <host>` output to pin the host key |

- With neither target configured, the workflow still runs and publishes images to GHCR; the deploy jobs are no-ops.
- GHCR packages inherit private visibility by default. Either make the packages public or authenticate the VPS/Coolify with a GitHub token that can read packages.
- Enable branch protection on `main` so deployments only follow reviewed, CI-passing merges.
- Alternative: skip the workflow entirely and let Coolify's own GitHub webhook build on every push. The workflow is for teams that want CI-gated deploys and prebuilt images.

### Day-2 release process

1. Open PR → CI runs.
2. Merge to `main` → CI passes → Deploy Production runs.
3. Watch Coolify deployment logs (or `docker compose logs` on the SSH path).
4. Run the smoke checks from Section 6.3 (at minimum: `/health/ready`, login, one upload, worker processed).
5. Tag/release notes as needed.

---

## 8. Phase 5 — Backups and restore (do not skip)

Back up **both** PostgreSQL and the `files` volume; a document's metadata and its stored objects/exports must match.

On the host (or as a Coolify scheduled task/cron; adjust the project name/volume names if you changed them):

```bash
# Database dump
docker compose --env-file /opt/docunexa/.env.production -f /opt/docunexa/deploy/docker-compose.prod.yml \
  exec -T db pg_dump -U docunexa -d docunexa | gzip > /backups/docunexa-db-$(date +%F-%H%M).sql.gz

# Private files volume (uploads + generated exports)
docker run --rm -v docunexa_files:/data:ro -v /backups:/backup alpine \
  tar czf /backups/docunexa-files-$(date +%F-%H%M).tar.gz -C /data .
```

- Copy backups off the VPS (Hostinger backup snapshots or object storage such as S3/Backblaze) and set retention (e.g. 7 daily, 4 weekly).
- Encrypt backups if they leave an encrypted disk.
- **Restore drill** (test on a disposable copy before you need it):
  1. `docker compose ... stop api worker web`
  2. Restore DB: `gunzip -c backup.sql.gz | docker compose ... exec -T db psql -U docunexa -d docunexa`
  3. Restore files: extract the tar into the `files` volume (or bind mount path).
  4. `docker compose ... up -d` and verify login, a document page and a file download.
- Migrations run automatically on API startup and are **forward-only**. Always take a dump before deploying a version with new migrations; rolling back code after a migration applied may require a database restore if the change is incompatible.

---

## 9. Alternative: Plain VPS + Docker Compose + Caddy

Use this if you do not want Coolify. Fewer moving parts, manual lifecycle.

1. On the VPS, install Docker Engine + Compose plugin from Docker's official repository.
2. Clone the repo to `/opt/docunexa`, create `/opt/docunexa/.env.production` (chmod 600) with the values from Section 5.
3. Install Caddy on the host and point it at loopback:

   ```caddyfile
   app.example.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   (Caddy obtains/renews TLS automatically; ensure DNS points to the VPS and ports 80/443 are open.)
4. First deploy (choose one):
   - Build on the VPS: `docker compose --env-file .env.production -f deploy/docker-compose.prod.yml up -d --build`
   - Pull prebuilt images from GitHub Actions: set `DOCUNEXA_BACKEND_IMAGE` / `DOCUNEXA_WEB_IMAGE` in `.env.production`, log the VPS into GHCR (`docker login ghcr.io`) if private, then `docker compose --env-file .env.production -f deploy/docker-compose.prod.yml pull && docker compose ... up -d`
5. Configure the SSH deploy secrets from Section 7. Subsequent `main` deploys pull the commit-tagged images and restart the stack.

`web` is published only on `127.0.0.1:3000` by Compose, so Caddy on the host can reach it while the port stays closed externally.

---

## 10. Rollback and incident notes

- **Coolify**: redeploy the previous successful deployment/image tag from the resource's deployment history.
- **SSH/Compose path**: re-run `up -d` with a previous SHA-tagged image (`DOCUNEXA_BACKEND_IMAGE=...:<old-sha> DOCUNEXA_WEB_IMAGE=...:<old-sha>`). If a forward-only migration ran, restore the pre-deploy DB dump if needed.
- **Worker crash/stall**: the worker container restarts on crash; in-flight jobs whose worker died are reclaimed after the 30-minute lease by the 60-second recovery sweep. Check `docker compose logs worker`, `/metrics` queue gauges, and the `processing_jobs` table.
- **API readiness failure**: `/health/ready` reports DB and storage checks. Confirm `db` health and the `files` volume permissions.
- **Disk full**: check uploads/exports volume growth and backup retention; prune Docker images (`docker image prune`) cautiously.

---

## 11. Post-deploy hardening and operations

- [ ] Remove/restrict public access to Coolify's port 8000.
- [ ] HTTPS-only; confirm HTTP redirects to HTTPS and cookies include `Secure`.
- [ ] Set `DOCUNEXA_METRICS_TOKEN` before any metrics scrape.
- [ ] Add an external uptime check on `https://app.example.com/` (and alerting).
- [ ] Schedule backups + off-site copy; run one restore test.
- [ ] Review OS and image updates monthly; rebuild/redeploy after pulling newer base images.
- [ ] Decide on AI extraction (`DOCUNEXA_PROVIDER` + key) vs deterministic rules; the UI labels the provider used.
- [ ] Decide whether local filesystem storage is acceptable or switch to `vercel-blob` with a token.
- [ ] Connect an email provider for password resets if self-service reset is required (not implemented in this repo).
- [ ] Rotate `DOCUNEXA_SIGNING_SECRET` and `POSTGRES_PASSWORD` if they were ever shared insecurely.

---

## 12. Go-live checklist (condensed)

1. [ ] Domain DNS points to the VPS.
2. [ ] Hostinger VPS provisioned, hardened, firewall enabled.
3. [ ] Coolify installed (or Caddy + Docker prepared).
4. [ ] Production env/secrets set (signing secret 32+, DB password, public origin).
5. [ ] `deploy/docker-compose.prod.yml` deployed; all four containers running/healthy.
6. [ ] HTTPS certificate valid; `https://app.example.com` serves the app.
7. [ ] `/api/v1/auth/me` returns JSON 401 without cookies.
8. [ ] Signup → upload → worker processes → review → approve → export download works.
9. [ ] Backups scheduled and off-sited; restore drill passed.
10. [ ] GitHub deploy workflow configured (optional) and tested with a dry smoke push.
11. [ ] Known limitations acknowledged: no email delivery, forward-only migrations, local storage unencrypted at rest, no worker heartbeat, single-VPS availability.

---

## 13. Alternatives

| Combination | Fit | Notes |
| --- | --- | --- |
| **Hostinger VPS + Coolify** (recommended) | Excellent | Runs the existing Compose stack; dashboard, TLS, deploy history. Needs VPS, not shared hosting. |
| **Hostinger VPS + Docker Compose + Caddy** | Good | Minimal moving parts; use the GitHub Actions workflow's SSH path for automation. |
| **Hostinger VPS + Dokploy / CapRover / Easypanel** | Good | Same Docker Compose resource concept; adapt domain mapping to `web:3000` and env vars from Section 5. |
| **Hostinger shared hosting** | Not suitable | No Docker, Postgres server or background worker. |
| **Vercel** | Partial only | Hosts the Next.js frontend and containerized backend API via Vercel Services, but the separate Rust worker and shared private filesystem are not provisioned by Vercel; would need redesign (e.g., external worker host + shared object storage) before it replaces the VPS stack. |
| **Hostinger VPS + Cloudflare in front** | Compatible | Point Cloudflare DNS at the VPS and keep Coolify/Caddy TLS (Full strict) or use Cloudflare origin certs. Not required; the app has no special CDN needs. Set `DOCUNEXA_PUBLIC_ORIGIN` to the exact public hostname users visit. |

---

## 14. Open decisions before launch

- Confirm the production hostname and whether Cloudflare or another DNS provider fronts it.
- Confirm whether to use Coolify (managed dashboard) or plain Compose + Caddy.
- Decide `deterministic` vs AI extraction provider and supply an API key if needed.
- Decide local volume storage vs Vercel Blob (`BLOB_READ_WRITE_TOKEN`).
- Decide how password resets will be handled given the missing email integration.
- Confirm the selected Hostinger VPS plan (KVM 2 recommended) and backup target/retention.
