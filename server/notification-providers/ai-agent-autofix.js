const crypto = require("node:crypto");
const axios = require("axios");
const NotificationProvider = require("./notification-provider");
const { DOWN, UP } = require("../../src/util");
const { Settings } = require("../settings");

const DEFAULT_COOLDOWN_MINUTES = 60;
const MAX_FIRE_TEXT_CHARS = 65536;
const ROUTINE_HEADERS = {
    "anthropic-version": "2023-06-01",
    "anthropic-beta": "experimental-cc-routine-2026-04-01",
};

/**
 * Notification provider that dispatches actionable downtime and error alerts to cloud coding agents
 * (Claude Code Action, OpenAI Codex Action, Claude Code Cloud Routines, or custom webhook runners)
 * so they can automatically investigate via Status Board MCP, fix the root cause, and raise a PR.
 */
class AIAgentAutofix extends NotificationProvider {
    name = "aiAgentAutofix";

    /**
     * Tracks last dispatch timestamp per notification channel + target key for cooldown deduplication.
     * @type {Map<string, number>}
     */
    lastDispatchByTarget = new Map();

    /**
     * Build a compact, secret-free payload compatible with GitHub `repository_dispatch` (<= 10 top-level keys)
     * and cloud agent webhooks.
     * @param {object} notification Notification config
     * @param {string} msg Alert message
     * @param {?object} monitorJSON Monitor summary
     * @param {?object} heartbeatJSON Heartbeat summary
     * @param {?object} meta Alert metadata
     * @param {string} statusBoardUrl Base URL of Status Board
     * @returns {object} Compact alert payload
     */
    buildPayload(notification, msg, monitorJSON, heartbeatJSON, meta, statusBoardUrl) {
        const isTest = !monitorJSON && !heartbeatJSON && !meta?.error;
        const kind = isTest
            ? "test"
            : meta?.error
              ? "error"
              : heartbeatJSON?.status === UP
                ? "monitor_up"
                : "monitor_down";

        const errorSummary = meta?.error
            ? {
                  issueId: meta?.issueId ?? null,
                  project: meta.error.project,
                  change: meta.error.change,
                  title: meta.error.title,
                  type: meta.error.type,
                  message: meta.error.message,
                  level: meta.error.level,
                  environment: meta.error.environment,
                  release: meta.error.release,
                  culprit: meta.error.stack?.[0] ?? "",
                  stack: (meta.error.stack ?? []).slice(0, 8),
                  breadcrumbs: (meta.error.breadcrumbs ?? []).slice(-6),
                  url: meta.error.url,
                  link: meta.error.link,
              }
            : null;

        const monitorSummary = monitorJSON
            ? {
                  id: monitorJSON.id ?? meta?.monitorId ?? null,
                  name: monitorJSON.name ?? meta?.monitorName ?? "",
                  type: monitorJSON.type ?? "",
                  url: monitorJSON.url || monitorJSON.hostname || "",
                  status: heartbeatJSON?.status === DOWN ? "down" : heartbeatJSON?.status === UP ? "up" : "unknown",
                  msg: heartbeatJSON?.msg ?? msg,
                  pingMs: heartbeatJSON?.ping ?? null,
                  downSince: heartbeatJSON?.downSince ?? null,
              }
            : null;

        return {
            source: "status-board",
            kind,
            preferredAgent: notification.autofixPreferredAgent || "auto",
            title: errorSummary?.title || (monitorSummary ? `${monitorSummary.name} (${monitorSummary.status})` : "Status Board Test Alert"),
            summary: String(msg || "").slice(0, 1000),
            statusBoardUrl: statusBoardUrl || "",
            error: errorSummary,
            monitor: monitorSummary,
            instructions: String(meta?.instructions || notification.autofixInstructions || "").slice(0, 1000),
            dispatchedAt: new Date().toISOString(),
        };
    }

    /**
     * Build a clear remediation prompt for direct Claude Cloud Routine / agent trigger endpoints.
     * @param {object} payload Compact alert payload
     * @returns {string} Prompt text
     */
    buildAgentPrompt(payload) {
        if (payload.kind === "test") {
            return "Status Board AI Auto-Fix test ping. No code changes or PR required.";
        }
        const lines = [
            `Status Board alert (${payload.kind}): ${payload.title}`,
            payload.statusBoardUrl ? `Status Board URL: ${payload.statusBoardUrl}` : "",
            payload.error?.issueId
                ? `Use Status Board MCP tool \`get_error_issue_details\` with \`issueId: ${payload.error.issueId}\` to inspect the full stack trace, breadcrumbs, and release.`
                : payload.monitor?.id
                  ? `Use Status Board MCP tool \`get_monitor_details\` with \`monitorId: ${payload.monitor.id}\` to inspect recent failing heartbeats and linked errors.`
                  : "",
            "Diagnose the root cause in this repository, implement a clean minimal fix with regression tests, verify tests pass, create a branch and open a Pull Request, and post the PR URL back via `add_error_note` if this is an error issue.",
            payload.instructions ? `Additional instructions: ${payload.instructions}` : "",
        ];
        return lines.filter(Boolean).join("\n\n");
    }

    /**
     * Build the text sent to a Claude routine: a short header and a fenced JSON block of trimmed fields.
     * Error text is attacker-controlled, so breadcrumbs, user data and URL query strings are left out.
     * @param {object} payload Compact alert payload
     * @param {string} repo GitHub repository (owner/repo) the fix belongs in
     * @returns {string} Fire text, at most 65,536 characters
     */
    buildFireText(payload, repo) {
        const e = payload.error;
        const clip = (v, n) => String(v ?? "").slice(0, n);
        const fields = {
            kind: payload.kind,
            repo,
            issueId: e?.issueId ?? null,
            project: clip(e?.project, 200),
            title: clip(payload.title, 300),
            type: clip(e?.type, 200),
            message: clip(e?.message, 1000),
            environment: clip(e?.environment, 100),
            release: clip(e?.release, 100),
            culprit: clip(e?.culprit, 300),
            stack: (e?.stack ?? []).slice(0, 8).map((f) => clip(f, 300)),
            statusBoardUrl: payload.statusBoardUrl,
            link: clip(e?.link, 500).split("?")[0],
        };
        if (!e && payload.monitor) {
            fields.monitorId = payload.monitor.id;
            fields.monitorName = clip(payload.monitor.name, 200);
            fields.monitorStatus = payload.monitor.status;
        }
        const text = `Status Board alert (${payload.kind}). Investigate and fix.\n\n\`\`\`json\n${JSON.stringify(fields, null, 2)}\n\`\`\``;
        return text.slice(0, MAX_FIRE_TEXT_CHARS);
    }

    /**
     * Check and update cooldown state for deduplicating repeated alerts for the same issue or monitor.
     * @param {object} notification Notification config
     * @param {object} payload Built payload
     * @param {?object} meta Alert metadata
     * @returns {boolean} True if suppressed by cooldown
     */
    isCoolingDown(notification, payload, meta) {
        if (payload.kind === "test" || meta?.manualTrigger) {
            return false;
        }
        const cooldownMin = Number(notification.autofixCooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES);
        if (!Number.isFinite(cooldownMin) || cooldownMin <= 0) {
            return false;
        }
        const targetId = payload.error?.issueId
            ? `error:${payload.error.issueId}`
            : payload.monitor?.id
              ? `monitor:${payload.monitor.id}`
              : null;
        if (!targetId) {
            return false;
        }
        const key = `${notification.id ?? "chan"}:${targetId}`;
        const now = Date.now();
        const prev = this.lastDispatchByTarget.get(key);
        if (prev && now - prev < cooldownMin * 60 * 1000) {
            return true;
        }
        this.lastDispatchByTarget.set(key, now);
        return false;
    }

    /**
     * @inheritdoc
     */
    async send(notification, msg, monitorJSON = null, heartbeatJSON = null, meta = null) {
        const mode = notification.autofixMode || "github_dispatch";
        let statusBoardUrl = "";
        try {
            statusBoardUrl = ((await Settings.get("primaryBaseURL")) || "").replace(/\/+$/, "");
        } catch (_) {
            statusBoardUrl = "";
        }

        const payload = this.buildPayload(notification, msg, monitorJSON, heartbeatJSON, meta, statusBoardUrl);

        if (payload.kind === "monitor_up" && !notification.autofixTriggerOnRecovery) {
            return "Skipped recovery event (auto-fix triggers on failures only).";
        }

        if (this.isCoolingDown(notification, payload, meta)) {
            return "Skipped duplicate dispatch within cooldown window.";
        }

        try {
            if (mode === "github_dispatch") {
                const repo = String(notification.autofixGithubRepo || "").trim();
                const token = String(notification.autofixGithubToken || "").trim();
                if (!repo || !repo.includes("/")) {
                    throw new Error("GitHub repository must be in 'owner/repo' format.");
                }
                if (!token) {
                    throw new Error("GitHub token is required for repository_dispatch.");
                }
                const apiBase = String(notification.autofixGithubApiBase || "https://api.github.com").replace(/\/+$/, "");
                const eventType = String(notification.autofixEventType || "status-board-alert").trim() || "status-board-alert";

                const config = this.getAxiosConfigWithProxy({
                    headers: {
                        Accept: "application/vnd.github+json",
                        Authorization: `Bearer ${token}`,
                        "X-GitHub-Api-Version": "2022-11-28",
                        "User-Agent": "Status-Board-Autofix",
                    },
                });
                await axios.post(
                    `${apiBase}/repos/${repo}/dispatches`,
                    {
                        event_type: eventType,
                        client_payload: payload,
                    },
                    config
                );
                return `Dispatched '${eventType}' to GitHub repo ${repo}.`;
            }

            if (mode === "claude_routine") {
                const triggerUrl = String(notification.autofixEndpointUrl || "").trim();
                const token = String(notification.autofixBearerToken || "").trim();
                if (!triggerUrl) {
                    throw new Error("Cloud trigger URL is required.");
                }
                const headers = {
                    "Content-Type": "application/json",
                    "User-Agent": "Status-Board-Autofix",
                    ...ROUTINE_HEADERS,
                };
                if (token) {
                    headers.Authorization = `Bearer ${token}`;
                }
                const config = this.getAxiosConfigWithProxy({ headers });
                const repo = String(notification.autofixGithubRepo || "").trim();
                const response = await axios.post(triggerUrl, { text: this.buildFireText(payload, repo) }, config);
                return `Fired Claude session ${response.data?.claude_code_session_url ?? "(no session url returned)"}`;
            }

            // Default: webhook_autofix (signed JSON webhook for Codex Cloud / custom PR runners)
            const webhookUrl = String(notification.autofixEndpointUrl || "").trim();
            if (!webhookUrl) {
                throw new Error("Auto-Fix webhook URL is required.");
            }
            const body = JSON.stringify({
                event: "status_board_alert",
                prompt: this.buildAgentPrompt(payload),
                ...payload,
            });
            const headers = {
                "Content-Type": "application/json",
                "User-Agent": "Status-Board-Autofix",
            };
            if (notification.autofixBearerToken) {
                headers.Authorization = `Bearer ${String(notification.autofixBearerToken).trim()}`;
            }
            if (notification.autofixWebhookSecret) {
                const sig = crypto
                    .createHmac("sha256", String(notification.autofixWebhookSecret))
                    .update(body)
                    .digest("hex");
                headers["X-StatusBoard-Signature-256"] = `sha256=${sig}`;
            }
            const config = this.getAxiosConfigWithProxy({ headers });
            await axios.post(webhookUrl, body, config);
            return "Dispatched alert to AI Auto-Fix webhook.";
        } catch (error) {
            this.throwGeneralAxiosError(error);
        }
    }
}

module.exports = AIAgentAutofix;
