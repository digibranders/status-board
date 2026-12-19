# Status Board Server Agent

The Status Board server agent runs on each monitored Linux host and pushes host and per-project resource metrics to Status Board over HTTPS (`POST /api/agent/v1/ingest`).

## Reverse proxy (nginx)

Nginx defaults to `client_max_body_size 1m;`. While normal 30-second batches are small, a backlog replay after an outage can exceed 1 MiB compressed (the ingest endpoint accepts up to 2 MiB compressed, up to 10 MiB uncompressed). Set `client_max_body_size 3m;` on `/api/agent/`:

```nginx
location /api/agent/ {
    client_max_body_size 3m;
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Enable **Settings -> Reverse Proxy -> Trust Proxy** in Status Board so `req.ip` reflects the real client IP for per-IP failed token rate limiting.

## Docker workloads

By default the installer leaves `SB_DOCKER_SOCKET` unset and does not grant Docker access. To collect container metrics, set `SB_DOCKER_SOCKET=/var/run/docker.sock` at install time. The installer looks up the socket's owning group via `stat -c %G` and adds `SupplementaryGroups=<group>` to `/etc/systemd/system/status-board-agent.service`. This grants `status-board-agent` read access to the Docker API.

## Token rotation

The install URL includes the server token in its query string so it appears in reverse proxy access logs. Rotate the server token in the Status Board server settings UI after setup if needed.
