# Contributing

Status Board is a Vue 3 frontend (`src/`) and a Node.js backend (`server/`) on SQLite or MariaDB. It is derived from
[Uptime Kuma](https://github.com/louislam/uptime-kuma) (MIT).

## Setup

Requires Node.js 26.2 or newer.

```bash
git clone https://github.com/digibranders/status-board.git
cd status-board
npm ci
npm run dev        # backend on :3001, Vite dev server with hot reload on :3000
```

Open <http://localhost:3000> and create the admin account on first start.

## Project layout

| Path                    | Contents                                                          |
| ----------------------- | ----------------------------------------------------------------- |
| `src/`                  | Frontend. UI primitives are in `src/components/ui`, see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) |
| `server/`               | Backend: socket handlers, monitor types, notification providers   |
| `db/knex_migrations/`   | Database migrations. Name them `YYYY-MM-DD-HHMM-description.js`   |
| `src/lang/en.json`      | Translation source. Every `$t("...")` key must exist here         |
| `test/`                 | Backend tests (`backend-test`) and Playwright tests (`e2e`)       |
| `docs/`                 | User documentation                                                |

## Before you open a pull request

```bash
npm run lint           # ESLint and Stylelint
npm run test-backend   # some tests start Docker containers, they fail without a Docker daemon
npm run build && npm run test-e2e
```

- Keep changes focused and add or update tests.
- Add new UI strings to `src/lang/en.json`. Other languages are not edited by hand.
- Use the design tokens and `src/components/ui` components. Do not add Bootstrap classes.
- Dependencies in `package.json` use `~` ranges (checked by `extra/check-package-json.mjs`).
- Database changes need a new migration. Never edit an existing one.

## Releasing

1. Update `version` in `package.json` and merge to `master`.
2. Push a tag, for example `git tag v3.0.0 && git push origin v3.0.0`.
3. The `Docker Publish` workflow builds and pushes `ghcr.io/digibranders/status-board:3.0.0` and `:latest`. Tags with a
   suffix such as `v3.1.0-beta.1` do not move `:latest`.
4. Create a GitHub release for the tag. The in-app update check reads the latest release.
