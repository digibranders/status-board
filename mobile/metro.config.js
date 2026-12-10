const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The error helpers in ../src are shared with the web app, so Metro must watch and bundle that folder too
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../src")];

module.exports = config;
