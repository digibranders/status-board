const express = require("express");
const { requireMcpAuth } = require("../mcp/auth");
const service = require("../mcp/service");
const manage = require("../monitors/manage");

/**
 * Format an error cleanly into a JSON HTTP response.
 * @param {import("express").Response} res Express response
 * @param {unknown} error Caught error
 * @returns {void}
 */
function handleApiError(res, error) {
    const msg = error instanceof Error ? error.message : String(error);
    const status = /not found/i.test(msg) ? 404 : /invalid|required|must be|cannot be less|limited to/i.test(msg) ? 400 : 500;
    res.status(status).json({ ok: false, msg });
}

/**
 * Authenticated REST API (`/api/v1/*`) used by the standalone stdio MCP CLI, GitHub Actions workflows,
 * and external integrations. Accepts Statusboard API keys (`uk...`), Bearer session tokens, and OAuth 2.1 tokens.
 * @returns {express.Router} Express router
 */
function createV1ApiRouter() {
    const router = express.Router();

    router.use("/api/v1", (req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-API-Key");
        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }
        next();
    });

    router.get("/api/v1/health", (req, res) => {
        res.json({ ok: true, service: "statusboard-v1-api", timestamp: new Date().toISOString() });
    });

    router.get("/api/v1/overview", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            res.json({ ok: true, ...(await service.getStatusOverview(req.mcpAuth.userId)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/alerts/triage", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            res.json({
                ok: true,
                ...(await service.getActiveAlertsTriageBundle(req.mcpAuth.userId, {
                    maxErrors: req.query.maxErrors ? Number(req.query.maxErrors) : undefined,
                    hours: req.query.hours ? Number(req.query.hours) : undefined,
                })),
            });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/monitors", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const monitors = await service.listMonitors(req.mcpAuth.userId, {
                status: typeof req.query.status === "string" ? req.query.status : undefined,
                type: typeof req.query.type === "string" ? req.query.type : undefined,
                search: typeof req.query.search === "string" ? req.query.search : undefined,
                tag: typeof req.query.tag === "string" ? req.query.tag : undefined,
                activeOnly: req.query.activeOnly === "true",
                limit: req.query.limit ? Number(req.query.limit) : undefined,
            });
            res.json({ ok: true, monitors });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/monitors/:id", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const details = await service.getMonitorDetails(req.mcpAuth.userId, Number(req.params.id), {
                heartbeatLimit: req.query.heartbeatLimit ? Number(req.query.heartbeatLimit) : undefined,
            });
            res.json({ ok: true, ...details });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/monitors/:id/pause", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            res.json({ ok: true, monitor: await service.pauseMonitor(req.mcpAuth.userId, Number(req.params.id)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/monitors/:id/resume", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            res.json({ ok: true, monitor: await service.resumeMonitor(req.mcpAuth.userId, Number(req.params.id)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/incidents", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const feed = await service.listIncidents(req.mcpAuth.userId, {
                state: typeof req.query.state === "string" ? req.query.state : undefined,
                before: typeof req.query.before === "string" ? req.query.before : undefined,
                limit: req.query.limit ? Number(req.query.limit) : undefined,
            });
            res.json({ ok: true, ...feed });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/incidents/ack", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const state = await service.acknowledgeIncident(req.mcpAuth.userId, req.body?.incidentKey);
            res.json({ ok: true, state });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/incidents/summary", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            res.json(await service.addIncidentSummary(req.mcpAuth.userId, req.body?.incidentKey, req.body?.summary));
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/incidents/snooze", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const state = await service.snoozeIncident(req.mcpAuth.userId, req.body?.incidentKey, req.body?.minutes);
            res.json({ ok: true, state });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/errors/projects", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const projects = await service.listErrorProjects(req.mcpAuth.userId);
            res.json({ ok: true, projects });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/errors/issues", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const data = await service.listErrorIssues(req.mcpAuth.userId, {
                status: typeof req.query.status === "string" ? req.query.status : undefined,
                projectId: req.query.projectId ? Number(req.query.projectId) : undefined,
                monitorId: req.query.monitorId ? Number(req.query.monitorId) : undefined,
                environment: typeof req.query.environment === "string" ? req.query.environment : undefined,
                search: typeof req.query.search === "string" ? req.query.search : undefined,
                hours: req.query.hours ? Number(req.query.hours) : undefined,
                sort: typeof req.query.sort === "string" ? req.query.sort : undefined,
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/errors/issues/:id", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            const data = await service.getErrorIssueDetails(
                req.mcpAuth.userId,
                Number(req.params.id),
                req.query.eventRowId ? Number(req.query.eventRowId) : null
            );
            res.json({ ok: true, ...data });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/errors/issues/bulk", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const result = await service.updateErrorIssues(req.mcpAuth.userId, req.body?.issueIds, req.body?.action);
            res.json(result);
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/errors/issues/:id/notes", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const result = await service.addErrorNote(req.mcpAuth.userId, Number(req.params.id), req.body?.note);
            res.json(result);
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/errors/issues/:id/autofix-result", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const result = await service.reportAutofixResult(req.mcpAuth.userId, Number(req.params.id), req.body ?? {});
            res.json(result);
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/status-pages", requireMcpAuth({ requiredScope: "mcp:read" }), async (req, res) => {
        try {
            res.json({ ok: true, statusPages: await service.listStatusPages() });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/status-pages/:slug/incidents", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const incident = await service.postStatusPageIncident(req.params.slug, req.body);
            res.json({ ok: true, incident });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/autofix/dispatch", requireMcpAuth({ requiredScope: "mcp:write" }), async (req, res) => {
        try {
            const result = await service.triggerAutofixDispatch(req.mcpAuth.userId, req.body ?? {});
            res.json(result);
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/monitors", requireMcpAuth({ requiredScope: "mcp:manage" }), async (req, res) => {
        try {
            res.json({ ok: true, ...(await manage.createMonitor(req.mcpAuth.userId, req.body)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.patch("/api/v1/monitors/:id", requireMcpAuth({ requiredScope: "mcp:manage" }), async (req, res) => {
        try {
            res.json({ ok: true, ...(await manage.updateMonitor(req.mcpAuth.userId, req.params.id, req.body)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.delete("/api/v1/monitors/:id", requireMcpAuth({ requiredScope: "mcp:manage" }), async (req, res) => {
        try {
            res.json({ ok: true, ...(await manage.deleteMonitor(req.mcpAuth.userId, req.params.id)) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.get("/api/v1/config", requireMcpAuth({ requiredScope: "mcp:manage" }), async (req, res) => {
        try {
            res.type("text/yaml").send(await manage.exportConfig(req.mcpAuth.userId));
        } catch (error) {
            handleApiError(res, error);
        }
    });

    router.post("/api/v1/config", requireMcpAuth({ requiredScope: "mcp:manage" }), express.text({ type: ["text/*", "application/yaml"], limit: "1mb" }), async (req, res) => {
        try {
            res.json({ ok: true, ...(await manage.applyConfig(req.mcpAuth.userId, req.body, { dryRun: req.query.dryRun === "true" })) });
        } catch (error) {
            handleApiError(res, error);
        }
    });

    return router;
}

module.exports = {
    createV1ApiRouter,
};
