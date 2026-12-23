import servers from "./servers";
import { debounce, wholeNumber } from "../util-runners";
import { zoneOffset } from "../util-zone";

// Whole strings, so the translation tools can find them
const DAY_LABELS = { 7: "Last 7 days",
    30: "Last 30 days",
    90: "Last 90 days" };

/**
 * Shared loading for the Runners report pages: one socket event that takes { days }, the day
 * choice kept in the address, and a silent refresh after a push.
 * The page sets `reportEvent` in its data. It may also set `dayChoices` and `defaultDays`
 * (7 and 30, default 7, when left alone), `pageBase` (a path prefix, for a page whose address
 * holds the thing it shows) and a computed `reportKey` that changes when it shows another thing.
 */
export default {
    mixins: [ servers ],
    data() {
        return {
            loading: true,
            busy: false,
            error: "",
            report: null,
            // The range the report on screen was fetched for; the address may already hold the next one
            reportDays: 7,
            reportSeq: 0,
            dayChoices: [ 7, 30 ],
            defaultDays: 7,
            pageBase: null,
        };
    },
    computed: {
        /**
         * The range from the address; anything the page does not offer means its default.
         * @returns {number} One of the page's day choices
         */
        days() {
            const days = wholeNumber(this.$route.query.days);
            return this.dayChoices.includes(days) ? days : this.defaultDays;
        },

        /**
         * The clock every other time on screen uses: the display time zone from Settings.
         * @returns {(ts: number) => number} Minutes east of UTC at a unix time
         */
        clock() {
            return zoneOffset(this.$root.timezone) ?? (() => 0);
        },

        /**
         * Changes when the page is shown another thing (another repo, another job).
         * @returns {string} Empty by default
         */
        reportKey() {
            return "";
        },

        /**
         * @returns {Array<{value: number, label: string}>} Choices for the range control
         */
        dayOptions() {
            return this.dayChoices.map((value) => ({
                value,
                label: this.$t(DAY_LABELS[value]),
            }));
        },
    },
    watch: {
        days() {
            if (this.pageActive()) {
                this.scheduleLoad.cancel();
                this.load();
            }
        },
        reportKey() {
            // The same page shown another repo or job: start over with the skeleton
            if (this.pageActive()) {
                this.scheduleLoad.cancel();
                this.report = null;
                this.load();
            }
        },
    },
    created() {
        this.pagePath = this.$route.path;
        this.scheduleLoad = debounce(() => this.load({ silent: true }));
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        // A reply that arrives after this is dropped
        this.reportSeq++;
        this.scheduleLoad.cancel();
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
            if (!this.canLoad()) {
                this.loading = false;
                this.busy = false;
                return Promise.resolve();
            }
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
            // The page shows the error itself, so no toast
            return this.callServersQuiet(this.reportEvent, request)
                .then((reply) => {
                    if (seq === this.reportSeq) {
                        this.report = reply;
                        this.reportDays = request.days;
                        this.error = "";
                    }
                })
                .catch((err) => {
                    // A background refresh keeps what is on screen once there is data
                    if (seq === this.reportSeq && (!silent || this.report === null)) {
                        this.error = err?.message || this.$t("Failed to load this page");
                    }
                })
                .finally(settle);
        },

        /**
         * The address also changes when leaving for another page, and that must not load.
         * @returns {boolean} True while the address is still this page's
         */
        pageActive() {
            return this.pageBase ? this.$route.path.startsWith(this.pageBase) : this.$route.path === this.pagePath;
        },

        /**
         * A page whose address cannot name anything to show returns false and never calls the server.
         * @returns {boolean} True by default
         */
        canLoad() {
            return true;
        },

        /**
         * Options a page adds to the request beside days.
         * @returns {object} Extra request options; none by default
         */
        extraOptions() {
            return {};
        },

        /**
         * Put the range in the address, leaving it out for the default and keeping the rest of the query.
         * @param {number} days One of the page's day choices
         * @returns {void}
         */
        setDays(days) {
            const query = { ...this.$route.query };
            delete query.days;
            if (days !== this.defaultDays) {
                query.days = String(days);
            }
            this.$router.replace({ path: this.$route.path, query });
        },
    },
};
