# Status Board documentation

| Guide                                                | What it covers                                           |
| ---------------------------------------------------- | -------------------------------------------------------- |
| [Reverse proxy](reverse-proxy.md)                    | Running behind nginx, Apache, Caddy or Traefik           |
| [Cloudflare Tunnel](reverse-proxy-cloudflare-tunnel.md) | Publishing Status Board through a Cloudflare Tunnel   |
| [Prometheus and API keys](prometheus-api-keys.md)    | Scraping `/metrics` with an API key                      |
| [Status badges](badges.md)                           | Embedding live status, uptime and response-time badges   |
| [Maintenance](maintenance.md)                        | Scheduling maintenance windows                           |

## Environment variables

| Variable                              | Purpose                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `UPTIME_KUMA_HOST` / `UPTIME_KUMA_PORT` | Address and port to listen on (default `::` and `3001`)                                 |
| `UPTIME_KUMA_DB_TYPE`                 | `sqlite`, `mariadb` or `embedded-mariadb`. Skips the database chooser on first start       |
| `UPTIME_KUMA_AUTH_SECRET`             | Secret used to sign sessions and encrypt 2FA secrets. Generated into `data/db-config.json` if unset |
| `UPTIME_KUMA_DISABLE_PWNED_CHECK`     | Set to `1` to skip the Have I Been Pwned lookup when passwords are set                    |
| `UPTIME_KUMA_DISABLE_FRAME_SAMEORIGIN`| Set to `1` to allow embedding pages in frames from other origins                          |
| `UPTIME_KUMA_WS_ORIGIN_CHECK`         | `cors-like` (default) or `bypass` for the WebSocket origin check                          |
| `UPTIME_KUMA_SSL_KEY` / `UPTIME_KUMA_SSL_CERT` | Serve HTTPS directly                                                          |
| `UPTIME_KUMA_CLOUDFLARED_TOKEN`       | Start a Cloudflare Tunnel on boot                                                         |

The password check sends only the first five characters of the password's SHA-1 hash to the Have I Been Pwned
range API. If the service cannot be reached, the password is accepted and a warning is logged.
