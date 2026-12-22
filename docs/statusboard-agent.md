# Statusboard Server Agent

The Statusboard server agent runs on each monitored Linux host and pushes host and per-project resource metrics to Statusboard over HTTPS (`POST /api/agent/v1/ingest`).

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

Enable **Settings -> Reverse Proxy -> Trust Proxy** in Statusboard so `req.ip` reflects the real client IP for per-IP failed token rate limiting.

## Docker workloads

By default the installer leaves `SB_DOCKER_SOCKET` unset and does not grant Docker access. To collect container metrics, set `SB_DOCKER_SOCKET=/var/run/docker.sock` at install time. The installer looks up the socket's owning group via `stat -c %G` and adds `SupplementaryGroups=<group>` to `/etc/systemd/system/statusboard-agent.service`. This grants `statusboard-agent` read access to the Docker API.

## Log lines of failed services

When a systemd unit fails, the agent sends its last 50 journal lines, so an incident can show why. Passwords, tokens and keys that match a known pattern are removed on the server itself, before sending. Other private text in a log is not recognised, so turn this off on servers whose logs hold personal data:

```bash
curl -fsSL "<install URL>" | sudo SB_LOG_TAIL=off sh
```

Every 10 minutes the agent also sums up the SSH sign-ins of the last 24 hours: who got in, from which address and how, and how many tries failed. The server page raises an urgent finding when a password worked after 10 or more failed tries from the same address, and a smaller one for any password sign-in or for 500 failed tries a day.

The installer adds the agent to the `systemd-journal` group for both. With `SB_LOG_TAIL=off` it does not.

## Security facts

From version 0.2.0 the agent also reports waiting updates, whether a reboot is needed, and TCP ports that listen on a public address. They appear on the Security tab of the server. A port counts as open when a service listens on it. The agent does not know about a firewall in front of it, so accept those findings.

Agents do not update themselves. Run the install command again to get a new version.

## Token rotation

The install URL includes the server token in its query string so it appears in reverse proxy access logs. Rotate the server token in the Statusboard server settings UI after setup if needed.
