# Seeding monitors and status pages

`seed-projects.js` adds the Digibranders projects to a Status Board database: HTTP monitors (a check every 2 minutes for APIs and critical apps, every 5 minutes for everything else, two failed checks in a row before a monitor counts as down, a 48 second timeout, certificate expiry notice on) and public status pages (one per product plus an overview called `digibranders`).

- **Safe to re-run, but it overwrites.** A monitor is matched by name and set back to the values in the script, so edits made to a seeded monitor are lost and a paused one is resumed. A status page is matched by its slug and left alone when it already exists, so edits you make to a page are never overwritten.
- **No alert channels.** Seeded monitors have no notification channel attached. Attach the Phone push channel, or any other channel, in the app or the web dashboard.
- **Customer-facing only on public pages.** Admin consoles, CMS, leads, sales and demo monitors are monitored but not listed on any status page.
- **Not indexed.** Status pages are created with search engine indexing switched off.

## Changing the list

Edit the `MONITORS` array (product, name, address, severity, kind, whether it is listed publicly) and the `PRODUCT_PAGES` array at the top of `seed-projects.js`. Addresses that are down, have no DNS or return a deliberate 404 on the root were left out on purpose.

## Running it on a Docker deployment

The script needs the `knex` and `better-sqlite3` packages, which the Status Board image has. Run it while the server is stopped, because monitors start the next time the server starts. Back up the data folder first.

```bash
cd /opt/status-board
docker compose stop status-board
cp -a data data.bak-seed-$(date +%Y%m%d-%H%M)

# Preview: prints what would change and writes nothing
docker run --rm --entrypoint node -e NODE_PATH=/app/node_modules \
  -v "$PWD/data:/app/data" ghcr.io/digibranders/status-board:edge \
  /app/extra/seed/seed-projects.js --db=/app/data/status-board.db --dry-run

# For real
docker run --rm --entrypoint node -e NODE_PATH=/app/node_modules \
  -v "$PWD/data:/app/data" ghcr.io/digibranders/status-board:edge \
  /app/extra/seed/seed-projects.js --db=/app/data/status-board.db

docker compose up -d status-board
```

The image only contains this script once it has been rebuilt from a commit that includes it. Until then, copy the file to the server and mount it into the container (`-v /tmp/seed:/seed:ro`, then `/seed/seed-projects.js`).

## Options

- `--db=<path>` the SQLite file, default `/app/data/status-board.db`.
- `--dry-run` runs everything in a transaction and rolls it back.
- `--user=<id>` the owner of the monitors. Required only when the database has more than one user.

## Checking the result

Each monitor shows up in the dashboard and the app after the server restarts, and the first checks run within a minute. Public pages are at `/status/<slug>`.
