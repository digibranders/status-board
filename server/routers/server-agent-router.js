const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");
const { promisify } = require("node:util");
const { log } = require("../../src/util");
const { TOKEN_PATTERN } = require("../servers/token");
const { findByToken } = require("../servers/servers");
const { PayloadError, parsePayload } = require("../servers/payload");
const { StatusboardServer } = require("../statusboard-server");

const gunzip = promisify(zlib.gunzip);

const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024;
const MAX_INFLATED_BYTES = 10 * 1024 * 1024;
const DEFAULT_REQUESTS_PER_MINUTE = 30;
const MAX_FAILED_AUTH_PER_MINUTE = 60;
const HOST_HEADER_PATTERN = /^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+)(:\d+)?$/;
const DOWNLOAD_FILES = new Map([
    ["amd64", { file: "statusboard-agent-linux-amd64", type: "application/octet-stream" }],
    ["arm64", { file: "statusboard-agent-linux-arm64", type: "application/octet-stream" }],
    ["amd64.sha256", { file: "statusboard-agent-linux-amd64.sha256", type: "text/plain; charset=utf-8" }],
    ["arm64.sha256", { file: "statusboard-agent-linux-arm64.sha256", type: "text/plain; charset=utf-8" }],
]);

/**
 * Resolve the agent dist folder, overridable via SB_AGENT_DIST for tests.
 * @returns {string} Absolute directory path
 */
function agentDistDir() {
    return process.env.SB_AGENT_DIST || path.resolve(__dirname, "../../agent/dist");
}

/**
 * Extract a safe base URL from request headers.
 * @param {express.Request} req Express request
 * @returns {?string} Base URL without trailing slash, or null if Host is invalid
 */
function resolveBaseUrl(req) {
    const rawProto = String(req.get("x-forwarded-proto") || req.protocol || "https")
        .split(",")[0]
        .trim()
        .toLowerCase();
    const proto = rawProto === "http" || rawProto === "https" ? rawProto : "https";
    const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "")
        .split(",")[0]
        .trim();
    if (!HOST_HEADER_PATTERN.test(rawHost)) {
        return null;
    }
    return `${proto}://${rawHost}`;
}

/**
 * Build the POSIX install script for Linux systemd hosts with cgroup v2.
 * @param {string} baseUrl Validated base URL
 * @param {string} token Validated agent token
 * @returns {string} POSIX shell script
 */
function buildInstallScript(baseUrl, token) {
    return `#!/bin/sh
set -eu

if [ "$(uname -s)" != "Linux" ]; then
    echo "Statusboard agent requires Linux." >&2
    exit 1
fi

if [ ! -f /sys/fs/cgroup/cgroup.controllers ]; then
    echo "Statusboard agent requires cgroup v2." >&2
    exit 1
fi

MACHINE="$(uname -m)"
case "$MACHINE" in
    x86_64) ARCH="amd64" ;;
    aarch64|arm64) ARCH="arm64" ;;
    *)
        echo "Unsupported architecture: $MACHINE" >&2
        exit 1
        ;;
esac

BASE_URL='${baseUrl}'
TOKEN='${token}'
BIN_PATH="/usr/local/bin/statusboard-agent"
UNIT_PATH="/etc/systemd/system/statusboard-agent.service"
SPOOL_DIR="/var/lib/statusboard-agent"

TMP_DIR="$(mktemp -d)"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

echo "Downloading statusboard-agent for linux/$ARCH..."
curl -fsSL "$BASE_URL/agent/download/$ARCH" -o "$TMP_DIR/agent"
curl -fsSL "$BASE_URL/agent/download/$ARCH.sha256" -o "$TMP_DIR/agent.sha256"

EXPECTED_SHA="$(awk '{print $1}' "$TMP_DIR/agent.sha256")"
ACTUAL_SHA="$(sha256sum "$TMP_DIR/agent" | awk '{print $1}')"
if [ -z "$EXPECTED_SHA" ] || [ "$EXPECTED_SHA" != "$ACTUAL_SHA" ]; then
    echo "Checksum verification failed." >&2
    exit 1
fi

install -m 0755 "$TMP_DIR/agent" "$BIN_PATH"

if ! id -u statusboard-agent >/dev/null 2>&1; then
    echo "Creating statusboard-agent user..."
    useradd --system --no-create-home --shell /usr/sbin/nologin statusboard-agent
fi

mkdir -p "$SPOOL_DIR"
chown statusboard-agent:statusboard-agent "$SPOOL_DIR"
chmod 0750 "$SPOOL_DIR"

echo "Writing /etc/statusboard-agent.env..."
umask 077
{
    printf 'SB_URL=%s/api/agent/v1/ingest\\n' "$BASE_URL"
    printf 'SB_TOKEN=%s\\n' "$TOKEN"
    if [ -n "\${SB_DOCKER_SOCKET:-}" ]; then
        printf 'SB_DOCKER_SOCKET=%s\\n' "$SB_DOCKER_SOCKET"
    fi
    if [ "\${SB_LOG_TAIL:-on}" = "off" ]; then
        printf 'SB_LOG_TAIL=off\\n'
    fi
} > /etc/statusboard-agent.env
chmod 600 /etc/statusboard-agent.env

echo "Installing systemd unit..."
DOCKER_GROUP_LINE=""
if [ -n "\${SB_DOCKER_SOCKET:-}" ]; then
    if [ ! -e "$SB_DOCKER_SOCKET" ]; then
        echo "Docker socket not found: $SB_DOCKER_SOCKET" >&2
        exit 1
    fi
    DOCKER_GROUP="$(stat -c %G "$SB_DOCKER_SOCKET")"
    if [ -z "$DOCKER_GROUP" ] || [ "$DOCKER_GROUP" = "UNKNOWN" ]; then
        DOCKER_GROUP="$(stat -c %g "$SB_DOCKER_SOCKET")"
    fi
    if [ -n "$DOCKER_GROUP" ]; then
        DOCKER_GROUP_LINE="SupplementaryGroups=$DOCKER_GROUP"
        echo "Note: SB_DOCKER_SOCKET grants statusboard-agent read access to the Docker API via group $DOCKER_GROUP."
    fi
fi
{
    cat <<'EOF'
[Unit]
Description=Statusboard monitoring agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=statusboard-agent
Group=statusboard-agent
EOF
    if [ -n "$DOCKER_GROUP_LINE" ]; then
        printf '%s\\n' "$DOCKER_GROUP_LINE"
    fi
    # Lets the agent read the last log lines of a unit that fails
    if [ "\${SB_LOG_TAIL:-on}" != "off" ] && getent group systemd-journal >/dev/null 2>&1; then
        echo "SupplementaryGroups=systemd-journal"
    fi
    cat <<'EOF'
EnvironmentFile=/etc/statusboard-agent.env
ExecStart=/usr/local/bin/statusboard-agent
Restart=always
RestartSec=5
MemoryMax=40M
CPUQuota=10%
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/statusboard-agent

[Install]
WantedBy=multi-user.target
EOF
} > "$UNIT_PATH"
chmod 0644 "$UNIT_PATH"

systemctl daemon-reload
systemctl enable --now statusboard-agent
systemctl restart statusboard-agent
echo "Statusboard agent installed and running."
echo "Note: the install URL token appears in access logs and can be rotated in the UI."
`;
}

/**
 * Error raised when a request body exceeds size limits.
 */
class BodyTooLargeError extends Error {
    /**
     * @param {string} message Error message
     */
    constructor(message = "Payload too large") {
        super(message);
        this.status = 413;
    }
}

/**
 * Read raw request body up to a hard byte limit.
 * @param {express.Request} request Express request
 * @param {number} limit Maximum bytes to read
 * @returns {Promise<Buffer>} Raw body buffer
 * @throws {BodyTooLargeError} When request exceeds limit
 */
async function readRawBody(request, limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) {
            throw new BodyTooLargeError("Payload too large");
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * Decode gzip or identity request body with inflated size cap.
 * @param {Buffer} raw Raw bytes
 * @param {string|undefined} encoding Content-Encoding header
 * @returns {Promise<Buffer>} Decoded bytes
 * @throws {BodyTooLargeError|PayloadError} When body exceeds inflated limit or has unsupported encoding
 */
async function decodeAgentBody(raw, encoding) {
    const enc = String(encoding || "identity")
        .trim()
        .toLowerCase();
    if (enc === "identity" || enc === "") {
        return raw;
    }
    if (enc !== "gzip") {
        throw new PayloadError(`Unsupported content encoding: ${enc}`);
    }
    try {
        return await gunzip(raw, { maxOutputLength: MAX_INFLATED_BYTES });
    } catch (err) {
        if (err.code === "ERR_BUFFER_TOO_LARGE") {
            throw new BodyTooLargeError("Inflated payload too large");
        }
        throw new PayloadError("Invalid gzip body");
    }
}

/**
 * Extract bearer token from Authorization header.
 * @param {unknown} header Raw Authorization header value
 * @returns {?string} Token string or null
 */
function extractBearerToken(header) {
    if (typeof header !== "string") {
        return null;
    }
    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
    return match ? match[1] : null;
}

/**
 * Create Express router for server agent ingestion.
 * Must be mounted before express.json().
 * @param {object} options Router configuration
 * @param {{accept: (serverRow: object, parsed: object) => boolean}} options.ingest Ingest queue
 * @param {number} options.requestsPerMinute Rate limit per server per minute
 * @param {() => number} options.now Clock returning ms since epoch
 * @returns {express.Router} Router instance
 */
function createServerAgentRouter({ ingest, requestsPerMinute = DEFAULT_REQUESTS_PER_MINUTE, now = Date.now }) {
    const router = express.Router();
    const windows = new Map();
    const failedAuthWindows = new Map();

    /**
     * Track per-server request count within the current 1-minute bucket.
     * @param {number} serverId Server ID
     * @returns {boolean} True when within limit
     */
    function withinLimit(serverId) {
        const minute = Math.floor(now() / 60000);
        let entry = windows.get(serverId);
        if (!entry || entry.minute !== minute) {
            entry = { minute, used: 0 };
            windows.set(serverId, entry);
        }
        entry.used += 1;
        return entry.used <= requestsPerMinute;
    }

    /**
     * Resolve client IP via the server's proxy-aware helper.
     * @param {express.Request} req Express request
     * @returns {Promise<string>} Resolved client IP string
     */
    async function resolveClientIp(req) {
        const rawIp = (req.connection && req.connection.remoteAddress) || (req.socket && req.socket.remoteAddress) || req.ip || "";
        const target = StatusboardServer.instance || StatusboardServer.prototype;
        const resolved = await target.getClientIPwithProxy(rawIp, req.headers);
        return resolved || "unknown";
    }

    /**
     * Return true when clientIp has already reached the failed-token cap this minute.
     * @param {string} clientIp Resolved client IP string
     * @returns {boolean} True when requests from this IP should be rejected with 429
     */
    function isFailedAuthLimited(clientIp) {
        const minute = Math.floor(now() / 60000);
        const entry = failedAuthWindows.get(clientIp);
        return Boolean(entry && entry.minute === minute && entry.used >= MAX_FAILED_AUTH_PER_MINUTE);
    }

    /**
     * Record a failed token lookup for clientIp within the current 1-minute window.
     * @param {string} clientIp Resolved client IP string
     * @returns {void}
     */
    function recordFailedAuth(clientIp) {
        const minute = Math.floor(now() / 60000);
        if (failedAuthWindows.size > 1000) {
            for (const [k, v] of failedAuthWindows) {
                if (v.minute !== minute) {
                    failedAuthWindows.delete(k);
                }
            }
        }
        let entry = failedAuthWindows.get(clientIp);
        if (!entry || entry.minute !== minute) {
            entry = { minute, used: 0 };
            failedAuthWindows.set(clientIp, entry);
        }
        entry.used += 1;
    }

    router.get("/agent/install.sh", (req, res) => {
        const token = typeof req.query.token === "string" ? req.query.token : "";
        if (!TOKEN_PATTERN.test(token)) {
            res.status(400).json({ ok: false, msg: "Invalid token" });
            return;
        }
        const baseUrl = resolveBaseUrl(req);
        if (!baseUrl) {
            res.status(400).json({ ok: false, msg: "Invalid host" });
            return;
        }
        res.set("Content-Type", "text/plain; charset=utf-8");
        res.set("Cache-Control", "no-store");
        res.set("Referrer-Policy", "no-referrer");
        res.send(buildInstallScript(baseUrl, token));
    });

    router.get("/agent/download/:arch", async (req, res) => {
        const entry = DOWNLOAD_FILES.get(req.params.arch);
        if (!entry) {
            res.status(404).end();
            return;
        }
        const filePath = path.join(agentDistDir(), entry.file);
        try {
            const data = await fs.readFile(filePath);
            res.set("Content-Type", entry.type);
            res.send(data);
        } catch {
            res.status(404).end();
        }
    });

    router.post("/api/agent/v1/ingest", async (req, res) => {
        try {
            const token = extractBearerToken(req.headers.authorization);
            const serverRow = await findByToken(token);
            if (!serverRow) {
                const clientIp = await resolveClientIp(req);
                const limited = isFailedAuthLimited(clientIp);
                recordFailedAuth(clientIp);
                if (limited) {
                    res.set("Retry-After", "60");
                    res.status(429).json({ ok: false, msg: "Rate limited" });
                    return;
                }
                res.status(401).json({ ok: false, msg: "Unauthorized" });
                return;
            }

            if (!withinLimit(serverRow.id)) {
                res.set("Retry-After", "60");
                res.status(429).json({ ok: false, msg: "Rate limited" });
                return;
            }

            const raw = await readRawBody(req, MAX_COMPRESSED_BYTES);
            const decoded = await decodeAgentBody(raw, req.headers["content-encoding"]);

            let json;
            try {
                json = JSON.parse(decoded.toString("utf8"));
            } catch {
                throw new PayloadError("Invalid JSON body");
            }

            const parsed = parsePayload(json, Math.floor(now() / 1000));
            if (!ingest.accept(serverRow, parsed)) {
                res.set("Retry-After", "60");
                res.status(429).json({ ok: false, msg: "Ingest queue full" });
                return;
            }

            res.status(202).json({ ok: true });
        } catch (err) {
            if (err instanceof BodyTooLargeError || err.status === 413) {
                res.status(413).json({ ok: false, msg: err.message });
                return;
            }
            if (err instanceof PayloadError || err.status === 400) {
                res.status(400).json({ ok: false, msg: err.message });
                return;
            }
            log.debug("servers", `Rejected agent ingest: ${err.message}`);
            res.status(400).json({ ok: false, msg: "Invalid payload" });
        }
    });

    return router;
}

module.exports = {
    createServerAgentRouter,
};
