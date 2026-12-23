import { buildAllProjects } from "../util-projects";
import { buildBrands, emptyBrandConfig } from "../util-brands";

const RELOAD_DEBOUNCE_MS = 400;
const SOCKET_TIMEOUT_MS = 8000;

/**
 * Loads everything the Projects screens show (server projects, error projects,
 * monitors, status pages, brand settings) and groups it into brands.
 * Used by the brands list and the brand page so they stay in step.
 */
export default {
    data() {
        return {
            fleetLoading: true,
            errorsLoading: true,
            fleetError: "",
            errorsError: "",
            failedServerNames: [],
            fleetServers: [],
            serverDetailsById: new Map(),
            errorProjects: [],
            brandConfig: emptyBrandConfig(),
            reloadTimer: null,
        };
    },
    computed: {
        /**
         * True only while both initial remote fetches are still in flight.
         * @returns {boolean} Loading flag
         */
        initialLoading() {
            return (this.fleetLoading && this.errorsLoading) || !this.$root.statusPageListLoaded;
        },

        /**
         * Unified items and server options built from live product sources.
         * @returns {{projects: Array<object>, servers: Array<object>}} Built aggregate data
         */
        built() {
            return buildAllProjects({
                fleetServers: this.fleetServers,
                serverDetailsById: this.serverDetailsById,
                errorProjects: this.errorProjects,
                monitorList: this.$root.monitorList,
                heartbeatList: this.$root.heartbeatList,
                uptimeList: this.$root.uptimeList,
                avgPingList: this.$root.avgPingList,
                statusPageList: this.$root.statusPageList,
            });
        },

        /**
         * All items across the product.
         * @returns {Array<object>} Unified items
         */
        allProjects() {
            return this.built.projects;
        },

        /**
         * Items grouped into brands plus the bucket of items with no brand.
         * @returns {{brands: Array<object>, ungrouped: object|null}} Grouping
         */
        brandResult() {
            return buildBrands(this.allProjects, this.brandConfig);
        },

        /**
         * Per-source error banners rendered without hiding healthy sources.
         * @returns {Array<{key: string, message: string}>} Active source error messages
         */
        sourceErrors() {
            const list = [];
            if (this.fleetError) {
                list.push({ key: "fleet", message: this.$t("allProjectsFleetFailed", { msg: this.fleetError }) });
            }
            if (this.errorsError) {
                list.push({ key: "errors", message: this.$t("allProjectsErrorsFailed", { msg: this.errorsError }) });
            }
            if (this.failedServerNames.length > 0) {
                list.push({
                    key: "partial-servers",
                    message: this.$t("allProjectsServerMetricsPartial", { servers: this.failedServerNames.join(", ") }),
                });
            }
            return list;
        },
    },
    mounted() {
        this.$root.emitter.on("serversChanged", this.scheduleReload);
        this.$root.emitter.on("errorsChanged", this.scheduleReload);
        this.loadAll();
    },
    beforeUnmount() {
        this.$root.emitter.off("serversChanged", this.scheduleReload);
        this.$root.emitter.off("errorsChanged", this.scheduleReload);
        clearTimeout(this.reloadTimer);
    },
    methods: {
        /**
         * Emit a socket request with a timeout so unavailable backends fail cleanly.
         * @param {string} event Socket event name
         * @param {...unknown} args Arguments
         * @returns {Promise<object>} Server reply
         */
        emitRequest(event, ...args) {
            return new Promise((resolve, reject) => {
                const socket = this.$root.getSocket();
                if (!socket) {
                    reject(new Error("Socket unavailable"));
                    return;
                }
                let settled = false;
                const timer = setTimeout(() => {
                    if (!settled) {
                        settled = true;
                        reject(new Error("Request timed out"));
                    }
                }, SOCKET_TIMEOUT_MS);

                socket.emit(event, ...args, (res) => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    clearTimeout(timer);
                    if (res?.ok) {
                        resolve(res);
                    } else {
                        reject(new Error(res?.msg || "Request failed"));
                    }
                });
            });
        },

        /**
         * Load fleet, per-server project details, error projects and brand settings independently.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep the lists on screen while refreshing
         * @returns {void}
         */
        loadAll({ silent = false } = {}) {
            this.loadServers({ silent });
            this.loadErrorProjects({ silent });
            this.loadBrandConfig();
        },

        /**
         * Load fleet servers and fan out getServerProjects for resource details.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep the lists on screen while refreshing
         * @returns {Promise<void>}
         */
        async loadServers({ silent = false } = {}) {
            if (!silent) {
                this.fleetLoading = true;
                this.fleetError = "";
                this.failedServerNames = [];
            }
            try {
                const fleetRes = await this.emitRequest("getFleet");
                const servers = Array.isArray(fleetRes.servers) ? fleetRes.servers : [];
                this.fleetServers = servers;
                const results = await Promise.allSettled(
                    servers.map((srv) => this.emitRequest("getServerProjects", srv.id))
                );
                const nextMap = new Map();
                const failedNames = [];
                results.forEach((res, idx) => {
                    const srv = servers[idx];
                    if (res.status === "fulfilled") {
                        nextMap.set(srv.id, res.value);
                    } else {
                        failedNames.push(srv.name || `#${srv.id}`);
                    }
                });
                this.serverDetailsById = nextMap;
                this.failedServerNames = failedNames;
                this.fleetError = "";
            } catch (err) {
                this.fleetError = err.message || "Failed to load servers";
            } finally {
                this.fleetLoading = false;
            }
        },

        /**
         * Load error tracking projects independently.
         * @param {object} options Load options
         * @param {boolean} options.silent Keep the lists on screen while refreshing
         * @returns {Promise<void>}
         */
        async loadErrorProjects({ silent = false } = {}) {
            if (!silent) {
                this.errorsLoading = true;
                this.errorsError = "";
            }
            try {
                const res = await this.emitRequest("getErrorProjects");
                this.errorProjects = Array.isArray(res.projects) ? res.projects : [];
                this.errorsError = "";
            } catch (err) {
                this.errorsError = err.message || "Failed to load error projects";
            } finally {
                this.errorsLoading = false;
            }
        },

        /**
         * Load how items are grouped into brands. A failure leaves the derived grouping in place.
         * @returns {Promise<void>}
         */
        async loadBrandConfig() {
            try {
                const res = await this.emitRequest("getProjectBrands");
                this.brandConfig = res.config || emptyBrandConfig();
            } catch {
                this.brandConfig = emptyBrandConfig();
            }
        },

        /**
         * Put an item in a brand, or pass "" to keep it out of every brand. Reverts if saving fails.
         * @param {string} itemKey Unified item key
         * @param {string} brandName Brand name, or "" for no brand
         * @returns {Promise<void>}
         */
        async assignToBrand(itemKey, brandName) {
            await this.saveBrandConfig({
                ...this.brandConfig,
                assignments: { ...this.brandConfig.assignments, [itemKey]: brandName },
            });
        },

        /**
         * Drop an explicit assignment so the item goes back to its derived brand.
         * @param {string} itemKey Unified item key
         * @returns {Promise<void>}
         */
        async resetAssignment(itemKey) {
            const assignments = { ...this.brandConfig.assignments };
            delete assignments[itemKey];
            await this.saveBrandConfig({ ...this.brandConfig, assignments });
        },

        /**
         * Save a new brand config, showing it at once and restoring the old one on failure.
         * @param {object} next New config
         * @returns {Promise<void>}
         */
        async saveBrandConfig(next) {
            const previous = this.brandConfig;
            this.brandConfig = next;
            try {
                const res = await this.emitRequest("setProjectBrands", next);
                this.brandConfig = res.config || next;
            } catch (err) {
                this.brandConfig = previous;
                this.$root.toastError(err.message || this.$t("brandsSaveFailed"));
            }
        },

        /**
         * Debounce live push refreshes when servers or errors change.
         * @returns {void}
         */
        scheduleReload() {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = setTimeout(() => {
                // Silent: agent reports arrive every 30 seconds and must not bring the skeleton back
                this.loadAll({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },
    },
};
