<div align="center" width="100%">
    <img src="./public/icon.svg" width="128" alt="Status Board logo" />
</div>

# Status Board

Self-hosted uptime monitoring with public status pages, built on [Uptime Kuma](https://github.com/louislam/uptime-kuma)
and given a fully custom interface.

## Features

- Monitor HTTP(s), keyword and JSON queries, TCP, ping, DNS, WebSocket, gRPC, push (heartbeat), Docker containers,
  databases (PostgreSQL, MySQL/MariaDB, MSSQL, MongoDB, Redis, Oracle), message brokers (MQTT, RabbitMQ, Kafka),
  SMTP, SFTP, SNMP, NTP, TLS certificates, game servers and more
- Notifications through Telegram, Discord, Slack, email (SMTP), webhooks and many other services
- Multiple public status pages, with custom domains, incidents and maintenance windows
- Certificate and domain-expiry monitoring
- Light and dark themes, responsive layout, multiple languages
- Two-factor authentication, API keys and a Prometheus `/metrics` endpoint
- SQLite (default) or MariaDB/MySQL storage

## Install

### Docker Compose

```bash
git clone https://github.com/digibranders/status-board.git
cd status-board
docker compose up -d --build
```

Status Board is now running on <http://localhost:3001>. Data is stored in `./data`.

To use the published image instead of building it, remove the `build:` block from `compose.yaml` and run
`docker compose up -d`. The image is `ghcr.io/digibranders/status-board`.

> [!WARNING]
> File systems like **NFS** are **not** supported for the data directory. Use a local directory or volume.

To listen on localhost only, publish the port as `127.0.0.1:3001:3001`.

### From source

Requires [Node.js](https://nodejs.org/en/download/) 26.2 or newer.

```bash
git clone https://github.com/digibranders/status-board.git
cd status-board
npm run setup        # installs dependencies and builds the frontend

node --import=tsx server/server.js
```

Run it in the background with [pm2](https://pm2.keymetrics.io/):
`pm2 start ecosystem.config.js`.

On first start you choose a database and create the admin account at <http://localhost:3001>.

## Configuration

Behind a reverse proxy? See [docs/reverse-proxy.md](docs/reverse-proxy.md). The environment variables and the
other guides are listed in [docs/README.md](docs/README.md).

## Development

```bash
npm ci
npm run dev                # backend on :3001 and the Vite dev server on :3000
npm run lint               # ESLint and Stylelint
npm run test-backend       # backend tests (some start Docker containers)
npm run test-e2e           # Playwright end-to-end tests
```

The interface is a Vue 3 app that uses the design system in `src/components/ui`; see
[DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## License and credits

MIT licensed, see [LICENSE](LICENSE). Status Board is derived from
[Uptime Kuma](https://github.com/louislam/uptime-kuma) by Louis Lam and contributors.
