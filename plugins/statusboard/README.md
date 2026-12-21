# Statusboard Plugin (Claude Code & OpenAI Codex)

Connects Claude Code and OpenAI Codex directly to **Statusboard** via MCP so coding agents can fetch live uptime monitors, outage incidents, and Sentry-compatible error stack traces, fix bugs with tests, and raise Pull Requests automatically.

## Install

### Claude Code Marketplace
```bash
claude plugin marketplace add digibranders/statusboard
claude plugin install statusboard@statusboard-marketplace
```

### OpenAI Codex Marketplace
Add this repository (`.agents/plugins/marketplace.json`) or install via Codex plugin manager, then set:
```bash
export STATUSBOARD_URL="https://statusboard.fynix.digital"
export STATUSBOARD_API_KEY="uk1_your_api_key_here"
```

### Direct Remote Streamable HTTP (Claude Code / Codex / Claude.ai / ChatGPT)
- MCP URL: `https://<your-statusboard>/mcp`
- Supports both **OAuth 2.1 (PKCE + Dynamic Client Registration)** and **`Authorization: Bearer <API_KEY>`**.

## Cloud Auto-Fix PR Workflows
Copy either workflow from `workflows/` into your target repo's `.github/workflows/` directory and configure **AI Agent Auto-Fix (Cloud PR)** in Statusboard Notifications.
