const crypto = require("node:crypto");
const axios = require("axios");
const NotificationProvider = require("./notification-provider");
const { DOWN, UP, log } = require("../../src/util");
const { Settings } = require("../settings");
const { claimAutofix, markAutofixFailed, markAutofixFired } = require("../errors/autofix-state");

const DEFAULT_COOLDOWN_MINUTES = 60;
const MAX_FIRE_TEXT_CHARS = 65536;
const MAX_FIRES_PER_PROJECT_PER_HOUR = 5;
// Manual dispatch can be triggered by a prompt-injected session, so it is bounded too
const MAX_MANUAL_FIRES_PER_PROJECT_PER_HOUR = 10;
const SUMMARY_KIND = "incident_summary";
const MAX_SUMMARY_REQUEST_CHARS = 40000;
const HOUR_MS = 60 * 60 * 1000;
const ROUTINE_HEADERS = {
    "anthropic-version": "2023-06-01",
    "anthropic-beta": "experimental-cc-routine-2026-04-01",
};

/**
 * @param {object} notification Notification config
 * @param {?object} meta Alert meta
 * @returns {string} The project's repository, else the one set on the channel
 */
function repoFor(notification, meta) {
    return String(meta?.repo || notification.autofixGithubRepo || "").trim();
}

/**
 * Notification provider that dispatches actionable downtime and error alerts to cloud coding agents
 * (Claude Code Action, OpenAI Codex Action, Claude Code Cloud Routines, or custom webhook runners)
 * so they can automatically investigate via Statusboard MCP, fix the root cause, and raise a PR.
 */
class AIAgentAutofix extends NotificationProvider {
    name = "aiAgentAutofix";

    /**
     * Tracks last dispatch timestamp per notification channel + target key for cooldown deduplication.
     * @type {Map<string, number>}
     */
    lastDispatchByTarget = new Map();

    /**
     * Fire times per project name for the hourly cap on error auto-fixes.
     * shortcut: resets on restart, move to error_activity counts if bursts after deploys matter
     * @type {Map<string, number[]>}
     */
    firesByProject = new Map();

    /**
     * Build a compact, secret-free payload compatible with GitHub `repository_dispatch` (<= 10 top-level keys)
     * and cloud agent webhooks.
     * @param {object} notification Notification config
     * @param {string} msg Alert message
     * @param {?object} monitorJSON Monitor summary
     * @param {?object} heartbeatJSON Heartbeat summary
     * @param {?object} meta Alert metadata
     * @param {string} statusboardUrl Base URL of Statusboard
     * @returns {object} Compact alert payload
     */
    buildPayload(notification, msg, monitorJSON, heartbeatJSON, meta, statusboardUrl) {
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
            source: "statusboard",
            kind,
            preferredAgent: notification.autofixPreferredAgent || "auto",
            title: errorSummary?.title || (monitorSummary ? `${monitorSummary.name} (${monitorSummary.status})` : "Statusboard Test Alert"),
            summary: String(msg || "").slice(0, 1000),
            statusboardUrl: statusboardUrl || "",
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
            return "Statusboard AI Auto-Fix test ping. No code changes or PR required.";
        }
        const lines = [
            `Statusboard alert (${payload.kind}): ${payload.title}`,
            payload.statusboardUrl ? `Statusboard URL: ${payload.statusboardUrl}` : "",
            payload.error?.issueId
                ? `Use Statusboard MCP tool \`get_error_issue_details\` with \`issueId: ${payload.error.issueId}\` to inspect the full stack trace, breadcrumbs, and release.`
                : payload.monitor?.id
                  ? `Use Statusboard MCP tool \`get_monitor_details\` with \`monitorId: ${payload.monitor.id}\` to inspect recent failing heartbeats and linked errors.`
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
            statusboardUrl: payload.statusboardUrl,
            link: clip(e?.link, 500).split(/[?#]/)[0],
        };
        if (!e && payload.monitor) {
            fields.monitorId = payload.monitor.id;
            fields.monitorName = clip(payload.monitor.name, 200);
            fields.monitorStatus = payload.monitor.status;
        }
        const text = `Statusboard alert (${payload.kind}). Investigate and fix.\n\n\`\`\`json\n${JSON.stringify(fields, null, 2)}\n\`\`\``;
        return text.slice(0, MAX_FIRE_TEXT_CHARS);
    }

    /**
     * Ask the agent what probably caused an incident. It answers later with the add_incident_summary tool.
     * @param {object} notification Notification config
     * @param {object} request What to send
     * @param {string} request.incidentKey Incident to answer for
     * @param {string} request.title Name of the monitor
     * @param {string} request.statusboardUrl Base URL of Statusboard
     * @param {string} request.report The incident as text, with everything untrusted in a fence at its end
     * @returns {Promise<{message: string, sessionUrl?: string}>} Result
     */
    async askForSummary(notification, { incidentKey, title, statusboardUrl, report }) {
        const text = [
            "Statusboard request (incident_summary). Change no code and open no pull request.",
            `Answer once with the Statusboard tool add_incident_summary, incidentKey "${incidentKey}", in at most 4000 characters of plain text.`,
            report,
        ].join("\n\n");
        const payload = {
            source: "statusboard",
            kind: SUMMARY_KIND,
            title,
            incidentKey,
            statusboardUrl,
            // GitHub takes at most 64 KB in all
            text: text.slice(0, MAX_SUMMARY_REQUEST_CHARS),
        };
        return this.dispatch(notification, notification.autofixMode || "github_dispatch", payload);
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
        let statusboardUrl = "";
        try {
            statusboardUrl = ((await Settings.get("primaryBaseURL")) || "").replace(/\/+$/, "");
        } catch (_) {
            statusboardUrl = "";
        }

        // The "Many new errors" summary has kind "error" but no error details
        if (meta?.kind === "error" && (!meta.error || !meta.issueId)) {
            return "Skipped: no error details to fix.";
        }

        const payload = this.buildPayload(notification, msg, monitorJSON, heartbeatJSON, meta, statusboardUrl);

        if (payload.kind === "monitor_up" && !notification.autofixTriggerOnRecovery) {
            return "Skipped recovery event (auto-fix triggers on failures only).";
        }

        if (payload.kind !== "error") {
            if (this.isCoolingDown(notification, payload, meta)) {
                return "Skipped duplicate dispatch within cooldown window.";
            }
            return (await this.dispatch(notification, mode, payload, meta)).message;
        }

        if (meta.autofix?.verdict !== "fix" && !meta.manualTrigger) {
            return `Skipped: ${meta.autofix?.category ?? "not classified as a code bug"}`;
        }
        const now = Date.now();
        const recent = (this.firesByProject.get(meta.monitorName) ?? []).filter((t) => now - t < HOUR_MS);
        this.firesByProject.set(meta.monitorName, recent);
        const cap = meta.manualTrigger ? MAX_MANUAL_FIRES_PER_PROJECT_PER_HOUR : MAX_FIRES_PER_PROJECT_PER_HOUR;
        if (recent.length >= cap) {
            log.warn("errors", `Auto-fix skipped for issue ${meta.issueId}: hourly cap reached for ${meta.monitorName}`);
            return meta.manualTrigger
                ? "Skipped: hourly auto-fix limit reached for this project."
                : "Skipped: too many auto-fixes for this project in the last hour.";
        }
        // Reserve the slot before the await, so alerts that arrive together cannot all pass the cap check.
        // A failed dispatch keeps its slot on purpose, to protect the routine's 30 per hour limit.
        recent.push(now);
        const releaseSlot = () => {
            const slots = this.firesByProject.get(meta.monitorName);
            const at = slots?.indexOf(now) ?? -1;
            if (at !== -1) {
                slots.splice(at, 1);
            }
        };
        let activityId;
        try {
            activityId = await claimAutofix(meta.issueId, { force: Boolean(meta.manualTrigger) });
        } catch (error) {
            releaseSlot();
            throw error;
        }
        if (activityId === null) {
            releaseSlot();
            return "Already dispatched";
        }

        let result;
        try {
            result = await this.dispatch(notification, mode, payload, meta);
        } catch (error) {
            await markAutofixFailed(activityId, error.message).catch((e) => log.error("errors", `Cannot release auto-fix claim: ${e.message}`));
            throw error;
        }
        await markAutofixFired(activityId, result.sessionUrl ?? result.message).catch((e) => log.error("errors", `Cannot record auto-fix session: ${e.message}`));
        return result.message;
    }

    /**
     * Send the payload to the configured agent endpoint.
     * @param {object} notification Notification config
     * @param {string} mode Auto-fix mode
     * @param {object} payload Built payload
     * @param {?object} meta Alert meta, whose repo is the project's repository
     * @returns {Promise<{message: string, sessionUrl?: string}>} Result text and the cloud session url, when there is one
     */
    async dispatch(notification, mode, payload, meta = null) {
        const isSummary = payload.kind === SUMMARY_KIND;
        try {
            if (mode === "github_dispatch") {
                const repo = repoFor(notification, meta);
                const token = String(notification.autofixGithubToken || "").trim();
                if (!repo || !repo.includes("/")) {
                    throw new Error("GitHub repository must be in 'owner/repo' format.");
                }
                if (!token) {
                    throw new Error("GitHub token is required for repository_dispatch.");
                }
                const apiBase = String(notification.autofixGithubApiBase || "https://api.github.com").replace(/\/+$/, "");
                // Its own event, so that workflows that fix alerts do not start
                const eventType = isSummary
                    ? "statusboard-incident-summary"
                    : String(notification.autofixEventType || "statusboard-alert").trim() || "statusboard-alert";

                const config = this.getAxiosConfigWithProxy({
                    headers: {
                        Accept: "application/vnd.github+json",
                        Authorization: `Bearer ${token}`,
                        "X-GitHub-Api-Version": "2022-11-28",
                        "User-Agent": "Statusboard-Autofix",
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
                return { message: `Dispatched '${eventType}' to GitHub repo ${repo}.` };
            }

            if (mode === "claude_routine") {
                // The routine prompt only handles error issues; the test ping still goes through
                if (payload.kind !== "error" && payload.kind !== "test" && !isSummary) {
                    return { message: "Skipped: the Claude routine mode handles error tracking alerts only." };
                }
                const triggerUrl = String(notification.autofixEndpointUrl || "").trim();
                const token = String(notification.autofixBearerToken || "").trim();
                if (!triggerUrl) {
                    throw new Error("Cloud trigger URL is required.");
                }
                if (!token) {
                    throw new Error("Bearer token is required for the Claude routine mode.");
                }
                const repo = repoFor(notification, meta);
                if (!repo && !isSummary) {
                    throw new Error("Repository must be in 'owner/repo' format.");
                }
                const headers = {
                    "Content-Type": "application/json",
                    "User-Agent": "Statusboard-Autofix",
                    Authorization: `Bearer ${token}`,
                    ...ROUTINE_HEADERS,
                };
                const config = this.getAxiosConfigWithProxy({ headers });
                const response = await axios.post(triggerUrl, { text: isSummary ? payload.text : this.buildFireText(payload, repo) }, config);
                const sessionUrl = response.data?.claude_code_session_url;
                return { message: `Fired Claude session ${sessionUrl ?? "(no session url returned)"}`, sessionUrl };
            }

            // Default: webhook_autofix (signed JSON webhook for Codex Cloud / custom PR runners)
            const webhookUrl = String(notification.autofixEndpointUrl || "").trim();
            if (!webhookUrl) {
                throw new Error("Auto-Fix webhook URL is required.");
            }
            const body = JSON.stringify({
                event: isSummary ? "statusboard_incident_summary" : "statusboard_alert",
                prompt: isSummary ? payload.text : this.buildAgentPrompt(payload),
                ...payload,
            });
            const headers = {
                "Content-Type": "application/json",
                "User-Agent": "Statusboard-Autofix",
            };
            if (notification.autofixBearerToken) {
                headers.Authorization = `Bearer ${String(notification.autofixBearerToken).trim()}`;
            }
            if (notification.autofixWebhookSecret) {
                const sig = crypto
                    .createHmac("sha256", String(notification.autofixWebhookSecret))
                    .update(body)
                    .digest("hex");
                headers["X-Statusboard-Signature-256"] = `sha256=${sig}`;
            }
            const config = this.getAxiosConfigWithProxy({ headers });
            await axios.post(webhookUrl, body, config);
            return { message: "Dispatched alert to AI Auto-Fix webhook." };
        } catch (error) {
            this.throwGeneralAxiosError(error);
        }
    }
}

module.exports = AIAgentAutofix;
