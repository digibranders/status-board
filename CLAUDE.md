# Statusboard

## Production

- SSH host: `oyechats-vps` (16 GB RAM, shared with the CleanStart portal and its Postgres, and other services). Do not touch their containers.
- Live at https://statusboard.fynix.digital: nginx (443, websocket upgrade, certbot Let's Encrypt) proxies to `127.0.0.1:3001`. DNS is the `statusboard` A record in the Cloudflare account of admin@digibranders.com, zone `fynix.digital`, DNS only, pointing at 201.18.204.36.
- Compose project in `/opt/statusboard`: `compose.yml`, `statusboard.env` (Brevo key and addresses, mode 600), `seed-projects.js`, `src/` (rsynced repo), `data/` (SQLite `statusboard.db`), `data.bak-*` (backups). The container is capped at 1 GB of RAM and uses about 250 MB.
- nginx files: `/etc/nginx/sites-available/statusboard` and `/etc/nginx/conf.d/connection-upgrade.conf`.
- Image `statusboard:local` is built on the box from `/opt/statusboard/src`. The `ghcr.io` images are private: only the deploy workflow pulls them, with a short-lived token (see `docs/deploy.md`). Do not pull them by hand. Check with the owner before a manual deploy.
- Maintenance: a weekly cron (user `portaldeploy`, Sunday 03:30) prunes Docker build cache older than 7 days and untagged images, logging to `/opt/cleanstart/docker-prune.log`.

### Rebuild and deploy

Once the pipeline in `docs/deploy.md` is set up, a merge to `main` deploys by itself (Docker Publish, then Deploy, with a data backup and automatic rollback). The steps below are the manual route and the fallback.

1. `rsync -az` the repo to `/opt/statusboard/src/`, leaving out `node_modules`, `.git`, `data`, `dist`, `tmp`, `private` and the top level `mobile` app. Keep `server/mobile`: the server needs it at runtime, so never exclude `mobile` by bare name.
2. On the box, with `nice -n 15` (needs `docker-buildx`): build the base once with `docker build -f docker/debian-base.dockerfile --target base3 -t statusboard-base:base3 .`, then `docker build -f docker/dockerfile --target release --build-arg BASE_IMAGE=statusboard-base:base3 -t statusboard:local .`.
3. Stop the container, copy `data` to `data.bak-<date>`, `docker compose up -d`, and check `/api/entry-page` returns 200.
4. Do not mount `custom-brevo.js`: the repo already has the Brevo provider and a mounted copy would override it.

### Admin, monitors and notifications

- Admin: username `admin` (usernames cannot contain `@`), email admin@fynix.digital, role `admin` in `better_auth_user` (without it Settings, Mobile app answers "Permission denied"). Set a password on the box with `docker exec -it statusboard node --import=tsx extra/reset-password.mts`.
- People and roles: Settings, Team. Rules, enforcement and known limits are in `docs/superpowers/specs/2026-12-22-team-roles.md`. Every new socket event needs an entry in `server/team/gate.js`, or it is refused.
- Monitors and pages come from `extra/seed/seed-projects.js` (see `extra/seed/README.md`): 45 monitors and 14 status pages. To run it, stop the container, back up `data`, then `docker run --rm --entrypoint node -e NODE_PATH=/app/node_modules -v $PWD/data:/app/data -v $PWD/seed-projects.js:/seed.js:ro statusboard:local /seed.js --db=/app/data/statusboard.db`, then start the container. It needs exactly one user, overwrites monitors by name, and never edits an existing status page (delete the page and its groups to rebuild it). Attach the channels below to any monitor it adds.
- Channels (both default, attached to every monitor): `Phone push` (type MobilePush) and `Email (Brevo)`, whose values come from `statusboard.env`. Brevo must allow `201.18.204.36` in its authorised IPs, otherwise email fails with 401.
- Runners: each repo webhook sends `workflow_job` (jobs) and `workflow_run` (title, number, who started it). Job logs and live steps need a read-only GitHub token (fine-grained, Actions: read), saved on the machine's page and stored encrypted. Logs are fetched when opened, never stored, and only admins can read them.
- Push: the Firebase service account for project `status-board-1` is saved in Settings, Mobile app (stored encrypted, do not keep the JSON on disk). Android phones register by signing in to the app. The iPhone (APNs) key is not set.

### Error projects

Error projects are rows in `error_project`. The DSN is `https://<public_key>@statusboard.fynix.digital/<id>`, and every project alerts through both channels. A project row can be recreated with the same id and key to keep an app's existing DSN working.

| Id | Project | App sets DSN in |
|---|---|---|
| 1 | OyeChats Backend | `SENTRY_DSN_BACKEND` on the VPS |
| 2 | OyeChats Dashboard | Vercel `oye-chats-platform` |
| 4 | CleanStart Partner Portal | `/opt/cleanstart/portal.env` |
| 5, 6 | Brandbasket Platform, Console | Brandbasket build env |
| 7 | GKR Hospitality | Vercel `gkrhospitality-website` |
| 8 | Photonmatters | Vercel `photonmatters-26` |
| 9 | Fynix Website | Vercel `fynix-digital-v2` |
| 10, 11 | Alsonotify Frontend, Backend | not yet set in the apps |

Source map upload tokens are created per project in the app and are not set anywhere yet.

## Branches

- The remote has two branches only: `development` and `main`. Do not push feature, fix, chore, docs, release or any other branch. Delete any that appear, including bot branches such as Dependabot, once they are merged or closed.
- Work in a local branch or worktree if you need one, then merge it into `development` and push `development`. Never push the local branch itself.
- `main` changes only through a pull request from `development`. Never push to `main` directly. Merging into `main` publishes the `edge` image, so merge only when told to.
- Keep `development` and `main` in sync: after a pull request into `main` merges, merge `main` back into `development` the same day.
- Before deleting a branch, check that all of its commits are already in `development` or `main`.
