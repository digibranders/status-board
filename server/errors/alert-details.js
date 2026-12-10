/*
 * What an email or webhook says about an error beyond the one line summary. It is built from the normalised event, so
 * secrets are already removed. Local variables, cookies and headers are left out on purpose: they leave the server.
 */

const MAX_FRAMES = 10;
const MAX_BREADCRUMBS = 10;
const MAX_TEXT = 300;

/**
 * @param {unknown} value Any value
 * @returns {string} Short single line of text
 */
function line(value) {
    if (value === undefined || value === null) {
        return "";
    }
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

/**
 * @param {object} context Browser or system context
 * @returns {string} Name and version
 */
function named(context) {
    return line([context?.name, context?.version].filter(Boolean).join(" "));
}

/**
 * @param {object} frame Stack frame
 * @returns {string} One line
 */
function frameLine(frame) {
    const where = `${frame.filename || frame.module || frame.abs_path || "?"}:${frame.lineno ?? "?"}`;
    const code = frame.context_line ? `  ${frame.context_line.trim()}` : "";
    return `${frame.function || "?"} (${where})${code}`.slice(0, MAX_TEXT);
}

/**
 * @param {string} projectName Project
 * @param {{change: string, title: string}} issue Issue the event opened or reopened
 * @param {object} event Normalised event
 * @param {string} link Address of the issue, empty when the server's address is not set
 * @returns {object} Fields for email and webhook
 */
function alertDetails(projectName, issue, event, link) {
    const exception = event.exceptions.at(-1);
    const { contexts, tags, user, request } = event;
    const headers = Object.fromEntries(
        Object.entries(request?.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value])
    );

    return {
        project: projectName,
        change: issue.change,
        title: issue.title,
        type: exception?.type ?? "",
        message: line(exception?.value || event.message),
        level: event.level,
        environment: event.environment,
        release: event.release,
        time: new Date().toISOString(),
        url: line(request?.url),
        eventId: event.eventId,
        requestId: line(tags.request_id ?? tags.requestId ?? headers["x-request-id"]),
        user: { id: line(user?.id), email: line(user?.email), username: line(user?.username) },
        browser: named(contexts.browser),
        os: named(contexts.client_os ?? contexts.os),
        device: line(contexts.device?.type ?? contexts.device?.model ?? contexts.device?.family),
        viewport: line(tags.viewport ?? contexts.viewport),
        stack: [...(exception?.frames ?? [])].reverse().slice(0, MAX_FRAMES).map(frameLine),
        breadcrumbs: event.breadcrumbs
            .slice(-MAX_BREADCRUMBS)
            .map((crumb) => line(`${crumb.category || crumb.type || "log"}: ${crumb.message || line(crumb.data)}`)),
        link,
    };
}

/**
 * @param {object} details From alertDetails
 * @returns {string} Plain text for an email
 */
function detailsText(details) {
    const user = [details.user.email, details.user.id, details.user.username].filter(Boolean).join(", ");
    const facts = [
        ["Error", [details.type, details.message].filter(Boolean).join(": ")],
        ["Project", details.project],
        ["Environment", details.environment],
        ["Release", details.release],
        ["Time", details.time],
        ["Page", details.url],
        ["User", user],
        ["Browser", details.browser],
        ["System", details.os],
        ["Device", details.device],
        ["Viewport", details.viewport],
        ["Request ID", details.requestId],
        ["Event ID", details.eventId],
    ]
        .filter(([, value]) => value)
        .map(([name, value]) => `${name}: ${value}`);

    return [
        facts.join("\n"),
        details.stack.length > 0 ? `Stack (newest call first)\n${details.stack.join("\n")}` : "",
        details.breadcrumbs.length > 0 ? `Leading up to it\n${details.breadcrumbs.join("\n")}` : "",
        details.link,
    ]
        .filter(Boolean)
        .join("\n\n");
}

module.exports = {
    alertDetails,
    detailsText,
};
