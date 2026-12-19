# Status Board MCP Server, Plugins, Marketplaces & Cloud Auto-Fix PRs

Status Board includes a built-in **Streamable HTTP MCP server**, **OAuth 2.1 Authorization Server**, **interactive MCP App UI (`ui://status-board/dashboard.html`)**, **authenticated REST API (`/api/v1/*`)**, **standalone `stdio` MCP CLI (`packages/status-board-mcp`)**, **installable plugins & marketplaces** for Claude Code, OpenAI Codex, and Antigravity/Gemini, and an **AI Agent Auto-Fix (Cloud PR)** notification provider.

---

## 1. Endpoints Exposed by Status Board

- **Remote MCP Endpoint (Streamable HTTP)**: `POST https://<your-status-board>/mcp`
- **OAuth 2.1 Protected Resource Metadata (RFC 9728)**: `GET /.well-known/oauth-protected-resource`
- **OAuth 2.1 Authorization Server Metadata (RFC 8414)**: `GET /.well-known/oauth-authorization-server`
- **OAuth 2.1 Dynamic Client Registration (RFC 7591)**: `POST /oauth/register`
- **OAuth 2.1 Authorize (PKCE S256) / Token / Revoke**: `/oauth/authorize`, `/oauth/token`, `/oauth/revoke`
- **REST API v1**: `GET/POST /api/v1/{overview,monitors,incidents,errors/...,status-pages,alerts/triage,autofix/dispatch}`

### Authentication Modes
Every `/mcp` and `/api/v1/*` request accepts:
1. **OAuth 2.1 Access Token** (used automatically by **ChatGPT**, **Claude.ai**, and OAuth-capable MCP clients).
2. **Status Board API Key** (`uk<id>_<secret>` created in **Settings → API Keys**) via `Authorization: Bearer <key>` or `X-API-Key: <key>`.
3. **BetterAuth Bearer Session Token** via `Authorization: Bearer <token>`.
4. **Disabled Auth mode** (when `disableAuth` is enabled on a private instance).

---

## 2. Connect to ChatGPT, Claude.ai, and Gemini Apps

### ChatGPT (Custom Connector / App)
1. Ensure Status Board is reachable over HTTPS (`Settings → General → Primary Base URL` set to `https://your-domain`).
2. In ChatGPT → **Settings → Connectors / Apps → Create**:
   - **MCP Server URL**: `https://<your-status-board>/mcp`
   - **Authentication**: OAuth (ChatGPT automatically discovers `/.well-known/oauth-protected-resource`, registers via `/oauth/register`, and opens Status Board's OAuth consent login).
3. ChatGPT can run all 17 tools and render the interactive `ui://status-board/dashboard.html` console widget inline.

### Claude.ai / Claude Desktop (Remote Connector or Local Plugin)
- **Claude.ai Web / Mobile**: Go to **Settings → Connectors → Add custom connector**, enter `https://<your-status-board>/mcp`, and sign in via OAuth 2.1.
- **Claude Code CLI**:
  ```bash
  claude mcp add --transport http status-board https://<your-status-board>/mcp \
    --header "Authorization: Bearer <YOUR_STATUS_BOARD_API_KEY>"
  ```
  Or install via the **Claude Code Plugin Marketplace** (see Section 3).

### Gemini / Antigravity / Cursor / Windsurf / VS Code
- Install into Antigravity, Cursor, Windsurf, Claude Desktop, or Gemini CLI with one command:
  ```bash
  node scripts/install-mcp-plugin.mjs --target=all --url=https://<your-status-board> --api-key=<YOUR_API_KEY>
  ```
- Or use the standalone npm package anywhere:
  ```bash
  STATUS_BOARD_URL=https://<your-status-board> STATUS_BOARD_API_KEY=<YOUR_API_KEY> npx status-board-mcp
  ```

---

## 3. Publish & Install via Claude & Codex Plugin Marketplaces

This repository ships ready-to-publish marketplace catalogs at the exact standard paths:

- **Claude Code Marketplace**: `.claude-plugin/marketplace.json` → plugin at `plugins/status-board/`
  ```bash
  claude plugin marketplace add <owner>/status-board
  claude plugin install status-board@status-board-marketplace
  ```
- **OpenAI Codex Marketplace**: `.agents/plugins/marketplace.json` → plugin at `plugins/status-board/` (`.codex-plugin/plugin.json`)
  ```bash
  codex plugin marketplace add <owner>/status-board
  ```
- **Antigravity / Gemini Plugin**: `plugins/antigravity-status-board/`

Both Claude and Codex marketplaces share `plugins/status-board/`, including a **zero-dependency `mcp/stdio-bridge.mjs`** so the plugin works immediately upon marketplace installation without needing `npm install`.

---

## 4. Automatic Alerts → Cloud Auto-Fix → Pull Request

Yes, Status Board can wake Claude Code or OpenAI Codex automatically in the cloud whenever a **new error**, **regressed error**, or **monitor downtime** occurs, fetch full stack traces & heartbeats via MCP, apply a verified fix, and **raise a PR**:

1. **In your target application repository**, add one (or both) workflow files from `plugins/status-board/workflows/`:
   - `.github/workflows/status-board-claude-autofix.yml` (`anthropics/claude-code-action`)
   - `.github/workflows/status-board-codex-autofix.yml` (`openai/codex-action`)
2. Set repository secrets/variables:
   - Variable `STATUS_BOARD_URL` = `https://<your-status-board>`
   - Secret `STATUS_BOARD_API_KEY` = Status Board API key (`uk...`)
   - Secret `ANTHROPIC_API_KEY` and/or `OPENAI_API_KEY`
3. **In Status Board → Settings → Notifications → Setup Notification**:
   - Choose **AI Agent Auto-Fix (Cloud PR)** (`aiAgentAutofix`).
   - Select **GitHub Actions `repository_dispatch`** (or **Claude Code Cloud Routine Trigger** / **HMAC-signed Webhook**).
   - Enter `owner/repo` and a GitHub PAT (`actions:write` or `repo`).
   - Attach this notification channel to your monitors and Error Tracking projects.

Built-in safeguards prevent runaway PRs: per-issue/monitor deduplication cooldown (default 60 min), automatic skip for recovery (`UP`) notifications and `dev`/`test`/`local`/`preview` error environments, and GitHub `client_payload` 10-key compliance.
