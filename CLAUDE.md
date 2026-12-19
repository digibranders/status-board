# Status Board

## Production

- SSH host: `azure-server` (the old alias `hr-azure` still works).
- Live at https://statusboard.fynix.digital. Compose project in `/opt/status-board`, data in `/opt/status-board/data` (SQLite).
- The server runs `ghcr.io/digibranders/status-board:edge`, which is published when `main` is updated.
- To deploy: back up the data folder, then pull and restart only the `status-board` service.
- The server has under 1 GB of RAM and is shared with other apps. Do not touch their containers.

## Branches

- The remote has two branches only: `development` and `main`. Do not push feature, fix, chore, docs, release or any other branch. Delete any that appear, including bot branches such as Dependabot, once they are merged or closed.
- Work in a local branch or worktree if you need one, then merge it into `development` and push `development`. Never push the local branch itself.
- `main` changes only through a pull request from `development`. Never push to `main` directly. Merging into `main` publishes the `edge` image, so merge only when told to.
- Keep `development` and `main` in sync: after a pull request into `main` merges, merge `main` back into `development` the same day.
- Before deleting a branch, check that all of its commits are already in `development` or `main`.
