# Deploy pipeline

A merge to `main` ships to the production VPS with no manual steps.

```
merge to main
  -> Docker Publish   builds and pushes ghcr.io/digibranders/status-board:edge and :sha-<commit>
  -> Deploy           SSH to the VPS, run deploy.sh with the sha tag
       -> pull image, back up data, start new version, wait until healthy
       -> if not healthy: restore the data backup and the previous image, fail the run
  -> public check     GET DEPLOY_HEALTH_URL (optional)
```

Merging into `main` is the release decision. Add required reviewers to the `production` environment if you want a click to approve each deploy.

## What runs on the server

`deploy/deploy.sh` is installed at `/opt/status-board/deploy.sh`. It is the only thing the CI key can run.

- It accepts one argument, `sha-<40 hex characters>`. Anything else is rejected before docker is touched.
- The registry token arrives on stdin and lives in a temporary Docker config that is deleted on exit. It is never logged.
- Order: lock, disk check, pull, stop, copy `data` to `data.bak-deploy-<time>`, tag the image as `status-board:local`, `docker compose up -d`, wait for the container health check and `/api/entry-page`.
- On failure: the failed `data` is kept as `data.failed-<time>`, the backup is restored, the previous image (`status-board:previous`) is started again, and the script exits non-zero so the workflow turns red.
- It keeps the 5 newest `data.bak-deploy-*` and `data.failed-*` folders and never touches other backups.
- A log is appended to `/opt/status-board/deploy.log`.

The migrations run when the new container starts, so a failed deploy leaves a database that the old version has not seen. That is why the rollback restores the backup rather than only the image. Anything written between the backup and the rollback is lost; the window is the health timeout, 3 minutes at most.

## One-time setup

Run these once, as root on `oyechats-vps`, then add the secrets in GitHub.

1. Install the script (root owned, so the CI user cannot edit it):

   ```bash
   install -o root -g root -m 755 deploy/deploy.sh /opt/status-board/deploy.sh
   ```

2. Create a key pair on any machine:

   ```bash
   ssh-keygen -t ed25519 -N "" -C status-board-ci -f ./sb-deploy-key
   ```

3. Lock the key to the script in root's `/root/.ssh/authorized_keys` (one line, with the public key from `sb-deploy-key.pub` at the end):

   ```
   command="/opt/status-board/deploy.sh",restrict ssh-ed25519 AAAA... status-board-ci
   ```

   The script runs as root on purpose: the `data` folder is owned by another user and the backup and restore must keep that ownership. The `command=` option means this key can run nothing else, and `restrict` turns off forwarding, ptys and agent use. Keep the line exactly as written. If root login is disabled in sshd (`PermitRootLogin no`), use `PermitRootLogin forced-commands-only` for this to work.

4. Add GitHub secrets to the `production` environment (Settings, Environments, production):

   | Name | Value |
   |---|---|
   | `DEPLOY_SSH_KEY` | the private key file `sb-deploy-key` |
   | `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <host>` |
   | `DEPLOY_HOST` | the VPS address |
   | `DEPLOY_USER` | `root` |

   Optional variable: `DEPLOY_HEALTH_URL` = `https://statusboard.fynix.digital/api/entry-page`.

   Delete `sb-deploy-key` from your machine afterwards.

5. Package access. After the first Docker Publish run, open the package `status-board` (repository, Packages, Package settings) and under "Manage Actions access" add this repository with Read access. Without it the pull fails with "denied".

6. nginx: the agent upload endpoint needs `client_max_body_size 3m;` in the location that proxies `/api/agent/`.

## Roll back by hand

Run the Deploy workflow from the Actions tab with the full sha of an older build. It is the same path as a normal deploy, so it backs up first.

If the server is unreachable from CI, on the box:

```bash
cd /opt/status-board
docker compose stop status-board
mv data data.bad && cp -a data.bak-deploy-<time> data
docker tag status-board:previous status-board:local
docker compose up -d status-board
```

## Changing the script

The server runs its own copy. After a change to `deploy/deploy.sh`, install it again with the command in step 1. The tests (`test/backend-test/test-deploy-script.js`) run it against stub `docker` and `curl` binaries.
