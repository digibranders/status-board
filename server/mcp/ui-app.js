const DASHBOARD_APP_URI = "ui://status-board/dashboard.html";

/**
 * Build the self-contained, responsive, theme-adaptive MCP App HTML document.
 * Implements SEP-1865 (`@modelcontextprotocol/ext-apps` JSON-RPC over postMessage)
 * and ChatGPT `window.openai` runtime compatibility with zero external network assets.
 * @returns {string} Complete HTML document
 */
function renderDashboardAppHtml() {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Status Board Live Console</title>
<style>
  :root {
    --bg-1: var(--color-background-primary, #0c1220);
    --bg-2: var(--color-background-secondary, #131c31);
    --bg-3: var(--color-background-tertiary, #1a2642);
    --fg-1: var(--color-text-primary, #f1f5f9);
    --fg-2: var(--color-text-secondary, #94a3b8);
    --border: var(--color-border-primary, rgba(148, 163, 184, 0.22));
    --ok: var(--color-text-success, #22c55e);
    --ok-bg: var(--color-background-success, rgba(34, 197, 94, 0.14));
    --warn: var(--color-text-warning, #f59e0b);
    --warn-bg: var(--color-background-warning, rgba(245, 158, 11, 0.15));
    --err: var(--color-text-danger, #ef4444);
    --err-bg: var(--color-background-danger, rgba(239, 68, 68, 0.15));
    --info: var(--color-text-info, #38bdf8);
    --info-bg: var(--color-background-info, rgba(56, 189, 248, 0.14));
    --font: var(--font-sans, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  @media (prefers-color-scheme: light) {
    :root:not([data-theme="dark"]) {
      --bg-1: var(--color-background-primary, #f8fafc);
      --bg-2: var(--color-background-secondary, #ffffff);
      --bg-3: var(--color-background-tertiary, #f1f5f9);
      --fg-1: var(--color-text-primary, #0f172a);
      --fg-2: var(--color-text-secondary, #475569);
      --border: var(--color-border-primary, rgba(15, 23, 42, 0.12));
    }
  }
  :root[data-theme="light"] {
    --bg-1: var(--color-background-primary, #f8fafc);
    --bg-2: var(--color-background-secondary, #ffffff);
    --bg-3: var(--color-background-tertiary, #f1f5f9);
    --fg-1: var(--color-text-primary, #0f172a);
    --fg-2: var(--color-text-secondary, #475569);
    --border: var(--color-border-primary, rgba(15, 23, 42, 0.12));
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    background: var(--bg-1);
    color: var(--fg-1);
    font-family: var(--font);
    font-size: 13px;
    line-height: 1.45;
  }
  .wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  .header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
    background: var(--bg-2); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px;
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .pulse { width: 10px; height: 10px; border-radius: 999px; background: var(--ok); box-shadow: 0 0 0 4px var(--ok-bg); }
  .pulse.degraded { background: var(--warn); box-shadow: 0 0 0 4px var(--warn-bg); }
  .pulse.outage { background: var(--err); box-shadow: 0 0 0 4px var(--err-bg); }
  .title { font-weight: 700; font-size: 15px; }
  .subtitle { color: var(--fg-2); font-size: 12px; }
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  button, select, input {
    font: inherit; color: var(--fg-1); background: var(--bg-3); border: 1px solid var(--border);
    border-radius: 8px; padding: 6px 10px;
  }
  button { cursor: pointer; font-weight: 600; transition: opacity 0.12s ease; }
  button:hover { opacity: 0.9; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary { background: var(--ok); color: #042f2e; border-color: transparent; }
  button.danger { background: var(--err-bg); color: var(--err); border-color: var(--err); }
  button.info { background: var(--info-bg); color: var(--info); border-color: transparent; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
  .stat {
    background: var(--bg-2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px;
  }
  .stat .label { color: var(--fg-2); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
  .stat .val { font-size: 22px; font-weight: 800; margin-top: 2px; }
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
  .tab { background: var(--bg-2); padding: 6px 12px; border-radius: 999px; font-size: 12px; }
  .tab.active { background: var(--info-bg); color: var(--info); border-color: var(--info); }
  .panel {
    background: var(--bg-2); border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
  }
  .panel-head {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    padding: 10px 14px; border-bottom: 1px solid var(--border);
  }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; min-width: 560px; }
  th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  th { font-size: 11px; color: var(--fg-2); text-transform: uppercase; letter-spacing: 0.04em; }
  tr:last-child td { border-bottom: none; }
  .pill {
    display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px;
    font-size: 11px; font-weight: 700; text-transform: uppercase;
  }
  .pill.up { background: var(--ok-bg); color: var(--ok); }
  .pill.down { background: var(--err-bg); color: var(--err); }
  .pill.pending, .pill.maintenance { background: var(--warn-bg); color: var(--warn); }
  .pill.paused, .pill.unknown { background: var(--bg-3); color: var(--fg-2); }
  .mono { font-family: var(--mono); font-size: 12px; }
  .muted { color: var(--fg-2); }
  .row-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .detail-box { padding: 14px; display: flex; flex-direction: column; gap: 10px; }
  pre.stack {
    margin: 0; padding: 10px; border-radius: 8px; background: var(--bg-1); border: 1px solid var(--border);
    font-family: var(--mono); font-size: 11.5px; overflow-x: auto; white-space: pre-wrap; word-break: break-word;
  }
  .empty { padding: 24px; text-align: center; color: var(--fg-2); }
  .toast {
    position: fixed; bottom: 14px; right: 14px; padding: 8px 12px; border-radius: 8px;
    background: var(--bg-3); border: 1px solid var(--border); font-size: 12px; display: none;
  }
  @media (max-width: 640px) {
    body { padding: 10px; }
    .stat .val { font-size: 18px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div class="brand">
      <div id="healthDot" class="pulse"></div>
      <div>
        <div class="title">Status Board Live Console</div>
        <div id="subtitle" class="subtitle">Connecting to MCP host...</div>
      </div>
    </div>
    <div class="toolbar">
      <input id="searchInput" type="search" placeholder="Filter monitors or errors..." aria-label="Filter">
      <button id="refreshBtn" type="button">Refresh</button>
      <button id="triageAgentBtn" type="button" class="primary">Ask Agent to Triage &amp; Fix</button>
    </div>
  </div>

  <div class="grid" id="summaryGrid"></div>

  <div class="tabs">
    <button type="button" class="tab active" data-tab="monitors">Monitors</button>
    <button type="button" class="tab" data-tab="errors">Error Issues</button>
    <button type="button" class="tab" data-tab="incidents">Open Outages</button>
  </div>

  <div id="mainPanel" class="panel">
    <div class="empty">Waiting for Status Board data...</div>
  </div>

  <div id="detailPanel" class="panel" style="display:none"></div>
</div>
<div id="toast" class="toast"></div>

<script>
(() => {
  const state = {
    overview: null,
    tab: "monitors",
    search: "",
    statusFilter: "all",
    selectedIssue: null,
    hostCaps: {},
    nextId: 1,
    pending: new Map(),
  };

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.style.display = "block";
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.style.display = "none"; }, 2600);
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function applyHostContext(ctx) {
    if (!ctx) return;
    if (ctx.theme) {
      document.documentElement.setAttribute("data-theme", ctx.theme);
    }
    const vars = ctx.styles && ctx.styles.variables;
    if (vars && typeof vars === "object") {
      for (const [k, v] of Object.entries(vars)) {
        if (typeof v === "string") {
          document.documentElement.style.setProperty(k, v);
        }
      }
    }
  }

  function postRpc(method, params) {
    const id = state.nextId++;
    return new Promise((resolve, reject) => {
      state.pending.set(id, { resolve, reject });
      window.parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
      setTimeout(() => {
        if (state.pending.has(id)) {
          state.pending.delete(id);
          reject(new Error("Host RPC timeout: " + method));
        }
      }, 25000);
    });
  }

  function notifyHost(method, params) {
    window.parent.postMessage({ jsonrpc: "2.0", method, params }, "*");
  }

  async function callTool(name, args = {}) {
    if (window.openai && typeof window.openai.callTool === "function") {
      return window.openai.callTool(name, args);
    }
    return postRpc("tools/call", { name, arguments: args });
  }

  async function sendAgentMessage(text) {
    if (window.openai && typeof window.openai.sendFollowUpMessage === "function") {
      await window.openai.sendFollowUpMessage({ prompt: text });
      showToast("Sent task to ChatGPT");
      return;
    }
    if (state.hostCaps.message) {
      await postRpc("ui/message", { role: "user", content: [{ type: "text", text }] });
      showToast("Sent task to agent conversation");
      return;
    }
    if (state.hostCaps.updateModelContext) {
      await postRpc("ui/update-model-context", { content: [{ type: "text", text }] });
      showToast("Attached context to next message");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied prompt to clipboard");
    } catch (_) {
      showToast("Prompt ready in console");
    }
  }

  function reportSize() {
    const h = Math.min(Math.max(document.documentElement.scrollHeight, 260), 800);
    notifyHost("ui/notifications/size-changed", { height: h, width: document.documentElement.scrollWidth });
  }

  function renderSummary() {
    const data = state.overview;
    const dot = document.getElementById("healthDot");
    const sub = document.getElementById("subtitle");
    const grid = document.getElementById("summaryGrid");
    if (!data || !data.counts) {
      grid.innerHTML = "";
      return;
    }
    const c = data.counts;
    dot.className = "pulse " + (data.overallHealth === "outage" ? "outage" : data.overallHealth === "degraded" ? "degraded" : "");
    sub.textContent = (data.primaryBaseURL ? data.primaryBaseURL + " • " : "") + "Updated " + new Date(data.generatedAt || Date.now()).toLocaleTimeString();
    const cards = [
      ["Monitors Up", c.up + " / " + c.totalMonitors, "up"],
      ["Monitors Down", c.down, c.down > 0 ? "down" : ""],
      ["Open Outages", c.openIncidents, c.openIncidents > 0 ? "down" : ""],
      ["Unresolved Errors", c.unresolvedErrors, c.unresolvedErrors > 0 ? "pending" : ""],
      ["Error Projects", c.errorProjects, ""],
    ];
    grid.innerHTML = cards.map(([label, val, cls]) =>
      '<div class="stat"><div class="label">' + esc(label) + '</div><div class="val ' + esc(cls) + '">' + esc(val) + "</div></div>"
    ).join("");
  }

  function renderPanel() {
    const panel = document.getElementById("mainPanel");
    const data = state.overview;
    if (!data) {
      panel.innerHTML = '<div class="empty">Loading Status Board data...</div>';
      return;
    }
    const q = state.search.trim().toLowerCase();

    if (state.tab === "monitors") {
      const rows = (data.monitors || []).filter((m) => {
        if (state.statusFilter !== "all" && m.status !== state.statusFilter) return false;
        if (!q) return true;
        return (m.name + " " + (m.url || "") + " " + (m.hostname || "") + " " + (m.lastMessage || "")).toLowerCase().includes(q);
      });
      panel.innerHTML =
        '<div class="panel-head"><strong>Monitors (' + rows.length + ')</strong>' +
        '<select id="statusFilter"><option value="all">All statuses</option><option value="down">Down</option><option value="pending">Pending</option><option value="up">Up</option><option value="paused">Paused</option></select></div>' +
        (rows.length === 0 ? '<div class="empty">No matching monitors.</div>' :
          '<div class="table-wrap"><table><thead><tr><th>Monitor</th><th>Status</th><th>24h Uptime</th><th>Ping</th><th>Last Message</th><th>Actions</th></tr></thead><tbody>' +
          rows.map((m) =>
            '<tr><td><strong>' + esc(m.name) + '</strong><div class="muted mono">' + esc(m.url || m.hostname || m.type) + '</div></td>' +
            '<td><span class="pill ' + esc(m.status) + '">' + esc(m.status) + '</span></td>' +
            '<td>' + (m.uptime24h != null ? esc(m.uptime24h + "%") : "—") + '</td>' +
            '<td>' + (m.lastPingMs != null ? esc(m.lastPingMs + " ms") : "—") + '</td>' +
            '<td class="muted">' + esc((m.lastMessage || "").slice(0, 70)) + '</td>' +
            '<td><div class="row-actions">' +
            (m.active ? '<button type="button" data-action="pause" data-id="' + m.id + '">Pause</button>' : '<button type="button" data-action="resume" data-id="' + m.id + '">Resume</button>') +
            (m.status === "down" ? '<button type="button" class="info" data-action="investigate-monitor" data-id="' + m.id + '">Fix</button>' : '') +
            '</div></td></tr>'
          ).join("") + '</tbody></table></div>');
      const sel = document.getElementById("statusFilter");
      if (sel) {
        sel.value = state.statusFilter;
        sel.onchange = (e) => { state.statusFilter = e.target.value; renderPanel(); };
      }
    } else if (state.tab === "errors") {
      const rows = (data.unresolvedErrors || []).filter((e) => {
        if (!q) return true;
        return (e.title + " " + (e.culprit || "") + " " + (e.projectName || "") + " " + (e.environment || "")).toLowerCase().includes(q);
      });
      panel.innerHTML =
        '<div class="panel-head"><strong>Unresolved Errors (' + rows.length + ')</strong><span class="muted">Click Inspect to view stack trace</span></div>' +
        (rows.length === 0 ? '<div class="empty">No unresolved errors.</div>' :
          '<div class="table-wrap"><table><thead><tr><th>Issue</th><th>Project / Env</th><th>Events</th><th>Last Seen</th><th>Actions</th></tr></thead><tbody>' +
          rows.map((e) =>
            '<tr><td><strong>' + esc(e.title) + '</strong><div class="muted mono">' + esc(e.culprit || "") + '</div></td>' +
            '<td>' + esc(e.projectName) + (e.environment ? ' <span class="pill unknown">' + esc(e.environment) + '</span>' : '') + '</td>' +
            '<td>' + esc(e.count) + '</td>' +
            '<td class="muted">' + esc(e.lastSeen || "") + '</td>' +
            '<td><div class="row-actions">' +
            '<button type="button" class="info" data-action="inspect-error" data-id="' + e.id + '">Inspect</button>' +
            '<button type="button" data-action="resolve-error" data-id="' + e.id + '">Resolve</button>' +
            '<button type="button" data-action="fix-error" data-id="' + e.id + '">Fix</button>' +
            '</div></td></tr>'
          ).join("") + '</tbody></table></div>');
    } else {
      const rows = (data.openIncidents || []).filter((i) => !q || (i.monitorName + " " + (i.cause || "")).toLowerCase().includes(q));
      panel.innerHTML =
        '<div class="panel-head"><strong>Open Outages (' + rows.length + ')</strong></div>' +
        (rows.length === 0 ? '<div class="empty">No open outages right now.</div>' :
          '<div class="table-wrap"><table><thead><tr><th>Monitor</th><th>Started</th><th>Cause</th><th>State</th><th>Actions</th></tr></thead><tbody>' +
          rows.map((i) =>
            '<tr><td><strong>' + esc(i.monitorName) + '</strong></td>' +
            '<td class="muted">' + esc(i.startedAt) + '</td>' +
            '<td>' + esc(i.cause || "") + '</td>' +
            '<td>' + (i.ackedAt ? '<span class="pill up">Acked</span>' : '<span class="pill down">Open</span>') + '</td>' +
            '<td><div class="row-actions">' +
            '<button type="button" data-action="ack-incident" data-key="' + esc(i.incidentKey) + '">Acknowledge</button>' +
            '<button type="button" data-action="snooze-incident" data-key="' + esc(i.incidentKey) + '">Snooze 30m</button>' +
            '</div></td></tr>'
          ).join("") + '</tbody></table></div>');
    }
    reportSize();
  }

  function renderDetail() {
    const box = document.getElementById("detailPanel");
    if (!state.selectedIssue) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    const d = state.selectedIssue;
    const issue = d.issue || {};
    const stackText = (d.formattedStack && d.formattedStack.length) ? d.formattedStack.join("\\n") : "No stack frames captured.";
    box.style.display = "block";
    box.innerHTML =
      '<div class="panel-head"><strong>Issue #' + esc(issue.id) + ': ' + esc(issue.title) + '</strong>' +
      '<div class="row-actions">' +
      '<button type="button" class="primary" data-action="fix-error" data-id="' + issue.id + '">Ask Agent to Fix &amp; Open PR</button>' +
      '<button type="button" class="info" data-action="autofix-cloud" data-id="' + issue.id + '">Trigger Cloud PR</button>' +
      '<button type="button" data-action="resolve-error" data-id="' + issue.id + '">Resolve</button>' +
      '<button type="button" data-action="close-detail">Close</button></div></div>' +
      '<div class="detail-box">' +
      '<div><span class="pill pending">' + esc(issue.projectName) + '</span> ' +
      (issue.environment ? '<span class="pill unknown">' + esc(issue.environment) + '</span> ' : '') +
      (issue.lastRelease ? '<span class="pill unknown">release: ' + esc(issue.lastRelease) + '</span>' : '') + '</div>' +
      '<div class="muted">Culprit: <span class="mono">' + esc(issue.culprit || "unknown") + '</span></div>' +
      '<pre class="stack">' + esc(stackText) + '</pre></div>';
    reportSize();
  }

  async function refreshOverview() {
    try {
      const res = await callTool("get_status_overview", {});
      if (res && res.structuredContent) {
        state.overview = res.structuredContent;
      } else if (res && res.counts) {
        state.overview = res;
      }
      renderSummary();
      renderPanel();
    } catch (err) {
      showToast(err.message || "Refresh failed");
    }
  }

  document.addEventListener("click", async (e) => {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) {
      state.tab = tabBtn.getAttribute("data-tab");
      document.querySelectorAll(".tab").forEach((el) => el.classList.toggle("active", el === tabBtn));
      renderPanel();
      return;
    }
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    const id = Number(btn.getAttribute("data-id"));
    const key = btn.getAttribute("data-key");
    try {
      if (action === "pause") {
        await callTool("pause_monitor", { monitorId: id });
        showToast("Monitor paused");
        await refreshOverview();
      } else if (action === "resume") {
        await callTool("resume_monitor", { monitorId: id });
        showToast("Monitor resumed");
        await refreshOverview();
      } else if (action === "inspect-error") {
        const res = await callTool("get_error_issue_details", { issueId: id });
        state.selectedIssue = res.structuredContent || res;
        renderDetail();
      } else if (action === "resolve-error") {
        await callTool("update_error_issues", { issueIds: [id], action: "resolved" });
        if (state.selectedIssue?.issue?.id === id) state.selectedIssue = null;
        renderDetail();
        showToast("Issue resolved");
        await refreshOverview();
      } else if (action === "ack-incident") {
        await callTool("acknowledge_incident", { incidentKey: key });
        showToast("Incident acknowledged");
        await refreshOverview();
      } else if (action === "snooze-incident") {
        await callTool("snooze_incident", { incidentKey: key, minutes: 30 });
        showToast("Incident snoozed 30m");
        await refreshOverview();
      } else if (action === "fix-error") {
        await sendAgentMessage("Investigate Status Board error issue #" + id + " using get_error_issue_details, locate the root cause in this codebase, fix it with tests, and add a note or resolve the issue.");
      } else if (action === "investigate-monitor") {
        await sendAgentMessage("Investigate Status Board monitor #" + id + " using get_monitor_details, diagnose why it is down, and fix the underlying service/code issue.");
      } else if (action === "autofix-cloud") {
        const res = await callTool("trigger_autofix_dispatch", { issueId: id });
        showToast(res?.isError ? "Cloud dispatch failed" : "Dispatched to Cloud Auto-Fix PR pipeline");
      } else if (action === "close-detail") {
        state.selectedIssue = null;
        renderDetail();
      }
    } catch (err) {
      showToast(err.message || "Action failed");
    }
  });

  document.getElementById("searchInput").addEventListener("input", (e) => {
    state.search = e.target.value || "";
    renderPanel();
  });
  document.getElementById("refreshBtn").addEventListener("click", refreshOverview);
  document.getElementById("triageAgentBtn").addEventListener("click", () => {
    sendAgentMessage("Call get_active_alerts_triage_bundle on Status Board, inspect all failing monitors and top unresolved errors, fix the root causes in code, verify tests pass, and prepare a PR.");
  });

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;
    if (msg.id !== undefined && state.pending.has(msg.id)) {
      const { resolve, reject } = state.pending.get(msg.id);
      state.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || "RPC error"));
      else resolve(msg.result);
      return;
    }
    if (msg.method === "ui/notifications/tool-result" && msg.params) {
      if (msg.params.structuredContent && msg.params.structuredContent.counts) {
        state.overview = msg.params.structuredContent;
        renderSummary();
        renderPanel();
      } else if (msg.params.structuredContent && msg.params.structuredContent.issue) {
        state.selectedIssue = msg.params.structuredContent;
        renderDetail();
      }
    } else if (msg.method === "ui/notifications/host-context-changed") {
      applyHostContext(msg.params);
    }
  });

  async function init() {
    if (window.openai && window.openai.toolOutput) {
      state.overview = window.openai.toolOutput;
      renderSummary();
      renderPanel();
      return;
    }
    try {
      const initResult = await postRpc("ui/initialize", {
        appInfo: { name: "Status Board", version: "1.0.0" },
        appCapabilities: {},
        protocolVersion: "2026-01-26",
      });
      state.hostCaps = (initResult && initResult.hostCapabilities) || {};
      applyHostContext(initResult && initResult.hostContext);
      notifyHost("ui/notifications/initialized", {});
      reportSize();
      if (!state.overview) {
        await refreshOverview();
      }
    } catch (_) {
      // Running in preview/standalone without MCP parent host
    }
  }

  new ResizeObserver(reportSize).observe(document.body);
  init();
})();
</script>
</body>
</html>`;
}

module.exports = {
    DASHBOARD_APP_URI,
    renderDashboardAppHtml,
};
