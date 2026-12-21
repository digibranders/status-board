# Statusboard documentation

| Guide                                                | What it covers                                           |
| ---------------------------------------------------- | -------------------------------------------------------- |
| [Reverse proxy](reverse-proxy.md)                    | Running behind nginx, Apache, Caddy or Traefik           |
| [Cloudflare Tunnel](reverse-proxy-cloudflare-tunnel.md) | Publishing Statusboard through a Cloudflare Tunnel   |
| [Prometheus and API keys](prometheus-api-keys.md)    | Scraping `/metrics` with an API key                      |
| [Status badges](badges.md)                           | Embedding live status, uptime and response-time badges   |
| [Maintenance](maintenance.md)                        | Scheduling maintenance windows                           |
| [Error tracking](error-tracking.md)                  | Receiving errors from Sentry SDKs, source maps, alerts   |

## Environment variables

| Variable                              | Purpose                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `STATUSBOARD_HOST` / `STATUSBOARD_PORT` | Address and port to listen on (default `::` and `3001`)                                 |
| `STATUSBOARD_DB_TYPE`                 | `sqlite`, `mariadb` or `embedded-mariadb`. Skips the database chooser on first start       |
| `STATUSBOARD_AUTH_SECRET`             | Secret used to sign sessions and encrypt 2FA secrets. Generated into `data/db-config.json` if unset |
| `STATUSBOARD_DISABLE_PWNED_CHECK`     | Set to `1` to skip the Have I Been Pwned lookup when passwords are set                    |
| `STATUSBOARD_DISABLE_FRAME_SAMEORIGIN`| Set to `1` to allow embedding pages in frames from other origins                          |
| `STATUSBOARD_WS_ORIGIN_CHECK`         | `cors-like` (default) or `bypass` for the WebSocket origin check                          |
| `STATUSBOARD_SSL_KEY` / `STATUSBOARD_SSL_CERT` | Serve HTTPS directly                                                          |
| `STATUSBOARD_CLOUDFLARED_TOKEN`       | Start a Cloudflare Tunnel on boot                                                         |

The password check sends only the first five characters of the password's SHA-1 hash to the Have I Been Pwned
range API. If the service cannot be reached, the password is accepted and a warning is logged.
