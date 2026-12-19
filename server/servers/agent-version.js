const fs = require("node:fs");
const path = require("node:path");

let latest = "0.1.0";
try {
    latest = fs.readFileSync(path.resolve(__dirname, "../../agent/VERSION"), "utf8").trim() || "0.1.0";
} catch {
    latest = "0.1.0";
}

module.exports = {
    LATEST_AGENT_VERSION: latest,
};
