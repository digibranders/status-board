const path = require("node:path");
const Database = require("../database");

// Outside data/upload on purpose: that directory is served to anyone

/**
 * @param {number} projectId Project
 * @returns {string} Where its source maps are kept
 */
function artifactDir(projectId) {
    return path.join(Database.dataDir, "sourcemaps", String(projectId));
}

/**
 * @param {number} projectId Project
 * @returns {string} Where its half-finished uploads are kept
 */
function chunkDir(projectId) {
    return path.join(Database.dataDir, "error-chunks", String(projectId));
}

module.exports = {
    artifactDir,
    chunkDir,
};
