import servers from "./servers";

const RELOAD_DEBOUNCE_MS = 500;

/**
 * Shared loading for the Repos, Workflows and Capacity pages: one socket event that takes
 * { days }, the 7 or 30 day choice kept in the address, and a silent refresh after a push.
 * The page sets `reportEvent` in its data.
 */
export default {
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            busy: false,
            error: "",
            report: null,
            reportSeq: 0,
            reloadTimer: null,
        };
    },
    computed: {
        /**
         * The range from the address; anything but 30 means 7.
         * @returns {number} 7 or 30
         */
        days() {
            const raw = this.$route.query.days;
            return (Array.isArray(raw) ? raw[0] : raw) === "30" ? 30 : 7;
        },

        /**
         * @returns {Array<{value: number, label: string}>} Choices for the range control
         */
        dayOptions() {
            return [
                { value: 7,
                    label: this.$t("Last 7 days") },
                { value: 30,
                    label: this.$t("Last 30 days") },
            ];
        },
    },
    watch: {
        days() {
            // The address also changes when leaving for another page, and that must not load
            if (this.$route.path === this.pagePath) {
                this.load();
            }
        },
    },
    created() {
        this.pagePath = this.$route.path;
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        // A reply that arrives after this is dropped
        this.reportSeq++;
        if (this.reloadTimer) {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = null;
        }
    },
    methods: {
        /**
         * Fetch the report for the chosen range. Only the newest request may change the screen.
         * @param {object} options Load options
         * @param {boolean} options.silent Refresh in the background: no skeleton, no error once data is shown
         * @returns {Promise<void>} Resolves when the request settles
         */
        load({ silent = false } = {}) {
            const seq = ++this.reportSeq;
            if (!silent) {
                this.error = "";
                // The first load shows the skeleton; a change of range keeps the table and dims it
                this.busy = this.report !== null;
                this.loading = this.report === null;
            }
            const request = { days: this.days, ...this.extraOptions() };
            const settle = () => {
                if (seq === this.reportSeq) {
                    this.loading = false;
                    this.busy = false;
                }
            };
            if (silent) {
                // Not callServers: it toasts every refusal, and a background refresh must stay silent
                return new Promise((resolve) => {
                    this.$root.getSocket().emit(this.reportEvent, request, (res) => {
                        if (seq === this.reportSeq) {
                            if (res?.ok) {
                                this.report = res;
                                this.error = "";
                            } else if (this.report === null) {
                                this.error = res?.msg || this.$t("Failed to load this page");
                            }
                        }
                        settle();
                        resolve();
                    });
                });
            }
            return this.callServers(this.reportEvent, request)
                .then((reply) => {
                    if (seq === this.reportSeq) {
                        this.report = reply;
                        this.error = "";
                    }
                })
                .catch((err) => {
                    if (seq === this.reportSeq) {
                        this.error = err?.message || this.$t("Failed to load this page");
                    }
                })
                .finally(settle);
        },

        /**
         * Options a page adds to the request beside days.
         * @returns {object} Extra request options; none by default
         */
        extraOptions() {
            return {};
        },

        /**
         * Debounce background reloads after a push event.
         * @returns {void}
         */
        scheduleLoad() {
            if (this.reloadTimer) {
                clearTimeout(this.reloadTimer);
            }
            this.reloadTimer = setTimeout(() => {
                this.reloadTimer = null;
                this.load({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },

        /**
         * Put the range in the address, leaving it out for the default of 7.
         * @param {number} days 7 or 30
         * @returns {void}
         */
        setDays(days) {
            this.$router.replace({ path: this.$route.path, query: days === 30 ? { days: "30" } : {} });
        },
    },
};
