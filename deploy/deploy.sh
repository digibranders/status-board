#!/usr/bin/env bash
# Deploys a Status Board image to this host and rolls back if it does not become healthy.
#
# Installed at /opt/status-board/deploy.sh (owned by root, not writable by the deploy user) and
# run over SSH through a forced command, see docs/deploy.md. Input:
#   - the image tag, in SSH_ORIGINAL_COMMAND (or as the first argument), for example sha-<40 hex>
#   - a registry token on stdin, used only to pull. It is kept in a temporary Docker config that is
#     removed on exit and is never written to the log.
#
# Steps: lock, pull, stop, back up the data folder, start the new image, wait for it to be healthy.
# On failure the old data and the old image are restored and the script exits non-zero.
set -euo pipefail

BASE_DIR="${SB_DEPLOY_DIR:-/opt/status-board}"
IMAGE_REPO="${SB_IMAGE_REPO:-ghcr.io/digibranders/status-board}"
CONTAINER="${SB_CONTAINER:-status-board}"
HEALTH_URL="${SB_HEALTH_URL:-http://127.0.0.1:3001/api/entry-page}"
HEALTH_TIMEOUT="${SB_HEALTH_TIMEOUT:-180}"
KEEP_BACKUPS="${SB_KEEP_BACKUPS:-5}"
MIN_FREE_KB="${SB_MIN_FREE_KB:-5242880}"
REGISTRY="${IMAGE_REPO%%/*}"
LOG_FILE="${SB_DEPLOY_LOG:-$BASE_DIR/deploy.log}"

log() {
    printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG_FILE" >&2
}

die() {
    log "ERROR: $*"
    exit 1
}

TAG="${SSH_ORIGINAL_COMMAND:-${1:-}}"
if [[ ! "$TAG" =~ ^sha-[0-9a-f]{40}$ ]]; then
    die "invalid image tag (expected sha-<40 hex characters>)"
fi
IMAGE="$IMAGE_REPO:$TAG"

[ -d "$BASE_DIR" ] || die "$BASE_DIR does not exist"
cd "$BASE_DIR"
[ -f compose.yml ] || die "compose.yml not found in $BASE_DIR"
[ -d data ] || die "data folder not found in $BASE_DIR"

# mkdir is atomic, so it works as a lock on every platform
LOCK_DIR="$BASE_DIR/.deploy.lock"
mkdir "$LOCK_DIR" 2>/dev/null || die "another deploy is running (remove $LOCK_DIR if it is stale)"
DOCKER_CONFIG_DIR=""
# shellcheck disable=SC2329  # runs through the EXIT trap
cleanup() {
    rm -rf "$LOCK_DIR"
    if [ -n "$DOCKER_CONFIG_DIR" ]; then
        rm -rf "$DOCKER_CONFIG_DIR"
    fi
}
trap cleanup EXIT

compose() {
    docker compose -f "$BASE_DIR/compose.yml" "$@"
}

wait_healthy() {
    local deadline=$((SECONDS + HEALTH_TIMEOUT))
    local state
    while [ "$SECONDS" -lt "$deadline" ]; do
        state="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER" 2>/dev/null || echo missing)"
        if [ "$state" != "unhealthy" ] && [ "$state" != "missing" ] && curl -fsS -o /dev/null --max-time 5 "$HEALTH_URL"; then
            if [ "$state" = "healthy" ] || [ "$state" = "none" ]; then
                return 0
            fi
        fi
        sleep 3
    done
    return 1
}

token="$(cat)"
[ -n "$token" ] || die "a registry token is required on stdin"

free_kb="$(df -Pk "$BASE_DIR" | awk 'NR==2 {print $4}')"
[ "${free_kb:-0}" -ge "$MIN_FREE_KB" ] || die "not enough free disk space (${free_kb:-0} KB free)"

log "deploy start: $IMAGE"
DOCKER_CONFIG_DIR="$(mktemp -d)"
printf '%s' "$token" | DOCKER_CONFIG="$DOCKER_CONFIG_DIR" docker login "$REGISTRY" -u deploy --password-stdin >/dev/null
DOCKER_CONFIG="$DOCKER_CONFIG_DIR" docker pull "$IMAGE" >/dev/null
rm -rf "$DOCKER_CONFIG_DIR"
DOCKER_CONFIG_DIR=""

new_id="$(docker image inspect -f '{{.Id}}' "$IMAGE")"
old_id="$(docker inspect -f '{{.Image}}' "$CONTAINER" 2>/dev/null || true)"
if [ -n "$old_id" ] && [ "$new_id" = "$old_id" ]; then
    log "already running $TAG, nothing to do"
    exit 0
fi

stamp="$(date -u +%Y%m%d-%H%M%S)"
backup="data.bak-deploy-$stamp"
if [ -n "$old_id" ]; then
    docker tag "$old_id" status-board:previous
fi

log "stopping $CONTAINER and backing up data to $backup"
compose stop "$CONTAINER"
cp -a data "$backup"

docker tag "$IMAGE" status-board:local
log "starting $TAG"
compose up -d "$CONTAINER"

if wait_healthy; then
    # keep the newest backups made by this script, never touch other folders
    for pattern in 'data.bak-deploy-*' 'data.failed-*'; do
        # the glob is meant to expand; ls fails when nothing matches, which is fine
        # shellcheck disable=SC2012,SC2086
        { ls -dt $pattern 2>/dev/null || true; } | tail -n +"$((KEEP_BACKUPS + 1))" | while read -r old; do rm -rf -- "$old"; done
    done
    log "deploy ok: $TAG"
    exit 0
fi

log "new version is not healthy, rolling back"
compose stop "$CONTAINER" || true
mv data "data.failed-$stamp"
cp -a "$backup" data
if [ -n "$old_id" ]; then
    docker tag status-board:previous status-board:local
fi
compose up -d "$CONTAINER"
if wait_healthy; then
    die "deploy failed, rolled back to the previous version (failed data kept in data.failed-$stamp)"
fi
die "deploy failed and the rollback is also unhealthy, check $BASE_DIR (backup: $backup)"
