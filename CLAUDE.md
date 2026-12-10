# Status Board

## Production

- SSH host: `azure-server` (the old alias `hr-azure` still works).
- Live at https://statusboard.fynix.digital. Compose project in `/opt/status-board`, data in `/opt/status-board/data` (SQLite).
- The server runs `ghcr.io/digibranders/status-board:edge`, which is published when `main` is updated.
- To deploy: back up the data folder, then pull and restart only the `status-board` service.
- The server has under 1 GB of RAM and is shared with other apps. Do not touch their containers.
