# Security Policy

## Reporting a Vulnerability

Please report security issues privately through GitHub's
[private vulnerability reporting](https://github.com/digibranders/status-board/security/advisories/new).
Do not open a public issue for a vulnerability.

Include the affected version, steps to reproduce and the impact. Reports about issues in third-party dependencies are
welcome only when you can show that Status Board is actually affected.

## Supported Versions

Security fixes are released for the latest version only. Please upgrade before reporting.

## Hardening checklist

- Run Status Board behind HTTPS (see [docs/reverse-proxy.md](docs/reverse-proxy.md)) and enable **Trust Proxy**.
- Use a strong admin password and enable two-factor authentication under **Settings → Security**.
- Keep `data/` on a local disk and back it up. It holds the database and the authentication secret.
- Set `STATUS_BOARD_AUTH_SECRET` if you want the secret to live outside `data/db-config.json`.
