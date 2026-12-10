# Status Board documentation

| Guide                                                | What it covers                                           |
| ---------------------------------------------------- | -------------------------------------------------------- |
| [Reverse proxy](reverse-proxy.md)                    | Running behind nginx, Apache, Caddy or Traefik           |
| [Cloudflare Tunnel](reverse-proxy-cloudflare-tunnel.md) | Publishing Status Board through a Cloudflare Tunnel   |
| [Prometheus and API keys](prometheus-api-keys.md)    | Scraping `/metrics` with an API key                      |
| [Status badges](badges.md)                           | Embedding live status, uptime and response-time badges   |
| [Maintenance](maintenance.md)                        | Scheduling maintenance windows                           |
| [Error tracking](error-tracking.md)                  | Receiving errors from Sentry SDKs, source maps, alerts   |

## Environment variables

| Variable                              | Purpose                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `STATUS_BOARD_HOST` / `STATUS_BOARD_PORT` | Address and port to listen on (default `::` and `3001`)                                 |
| `STATUS_BOARD_DB_TYPE`                 | `sqlite`, `mariadb` or `embedded-mariadb`. Skips the database chooser on first start       |
| `STATUS_BOARD_AUTH_SECRET`             | Secret used to sign sessions and encrypt 2FA secrets. Generated into `data/db-config.json` if unset |
| `STATUS_BOARD_DISABLE_PWNED_CHECK`     | Set to `1` to skip the Have I Been Pwned lookup when passwords are set                    |
| `STATUS_BOARD_DISABLE_FRAME_SAMEORIGIN`| Set to `1` to allow embedding pages in frames from other origins                          |
| `STATUS_BOARD_WS_ORIGIN_CHECK`         | `cors-like` (default) or `bypass` for the WebSocket origin check                          |
| `STATUS_BOARD_SSL_KEY` / `STATUS_BOARD_SSL_CERT` | Serve HTTPS directly                                                          |
| `STATUS_BOARD_CLOUDFLARED_TOKEN`       | Start a Cloudflare Tunnel on boot                                                         |

The password check sends only the first five characters of the password's SHA-1 hash to the Have I Been Pwned
range API. If the service cannot be reached, the password is accepted and a warning is logged.
