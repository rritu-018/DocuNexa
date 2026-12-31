#!/bin/sh
# Installed on the VPS as /usr/local/bin/docunexa-deploy. The deploy key in
# authorized_keys can run only this, with a commit as its one argument:
#   restrict,command="/usr/local/bin/docunexa-deploy" ssh-ed25519 ...
# Replaces the api and worker with that commit's image. The database keeps
# running. If the new api does not become healthy, the old image comes back.
set -eu

IMAGE=ghcr.io/rritu-018/docunexa-api
PROJECT_DIR=${DOCUNEXA_DIR:-/docker/docunexa}

sha=${SSH_ORIGINAL_COMMAND:-${1:-}}
case $sha in
  *[!0-9a-f]*) echo "expected a commit sha" >&2; exit 2 ;;
esac
[ "${#sha}" -eq 40 ] || { echo "expected a commit sha" >&2; exit 2; }

cd "$PROJECT_DIR"
exec 9> /run/lock/docunexa-deploy.lock
flock -w 300 9 || { echo "another deploy is still running" >&2; exit 1; }

start() {
  docker compose up -d --no-deps --pull never --wait --wait-timeout 120 api &&
    docker compose up -d --no-deps --pull never worker
}

old=$(docker inspect -f '{{.Image}}' docunexa-api-1)
docker pull -q "$IMAGE:$sha"
new=$(docker image inspect -f '{{.Id}}' "$IMAGE:$sha")
if [ "$old" = "$new" ]; then
  echo "backend unchanged, nothing to restart"
  exit 0
fi

# Migrations only go forward, so keep a copy from just before this version.
docker compose exec -T backup sh -c '
  export PGPASSWORD="$(cat /secrets/db)"
  pg_dump -h db -U docunexa -Fc docunexa > /backups/before-deploy.tmp &&
  mv /backups/before-deploy.tmp /backups/before-deploy.dump'

docker tag "$old" "$IMAGE:previous"
docker tag "$IMAGE:$sha" "$IMAGE:latest"
if start; then
  docker image rm "$IMAGE:$sha" > /dev/null 2>&1 || true
  echo "deployed $sha"
  exit 0
fi

echo "the new version did not become healthy, going back" >&2
docker compose logs --no-color --tail 30 api >&2 || true
docker tag "$IMAGE:previous" "$IMAGE:latest"
if start; then echo "the previous version is running again" >&2
else echo "THE PREVIOUS VERSION DID NOT START EITHER" >&2; fi
exit 1
