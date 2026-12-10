/**
 * Calls and formatting shared by the error tracking pages.
 */
export default {
    computed: {
        /**
         * @returns {URL} Address apps send events to
         */
        errorBaseUrl() {
            return new URL(this.$root.info.primaryBaseURL || window.location.origin);
        },
    },
    methods: {
        /**
         * Call the server, showing a toast when it refuses.
         * @param {string} event Socket event
         * @param {...unknown} args Arguments
         * @returns {Promise<object>} Server answer
         */
        callErrors(event, ...args) {
            return new Promise((resolve, reject) => {
                this.$root.getSocket().emit(event, ...args, (res) => {
                    if (res.ok) {
                        resolve(res);
                    } else {
                        this.$root.toastError(res.msg);
                        reject(new Error(res.msg));
                    }
                });
            });
        },

        /**
         * @param {string} text Text for the clipboard
         * @returns {Promise<void>} Resolves when copied, rejects after telling the user it failed
         */
        copyText(text) {
            // The clipboard API exists only on HTTPS and localhost
            const written = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
            return written.catch((error) => {
                this.$root.toastError(this.$t("errorCopyFailed"));
                throw error;
            });
        },

        /**
         * @param {object} project Project from the server
         * @returns {{dsn: string, baseUrl: string, slug: string}} What its setup guide needs
         */
        projectSetup(project) {
            const { protocol, host, pathname } = this.errorBaseUrl;
            return {
                dsn: `${protocol}//${project.publicKey}@${host}${pathname.replace(/\/+$/, "")}/${project.id}`,
                baseUrl: this.errorBaseUrl.href.replace(/\/+$/, ""),
                slug: project.slug,
            };
        },

        /**
         * @param {string} time Stored time
         * @returns {string} How long ago
         */
        ago(time) {
            return time ? this.$root.toDayjs(time).fromNow() : "";
        },

        /**
         * @param {string} level Event level
         * @returns {string} Badge variant
         */
        levelVariant(level) {
            if (level === "fatal" || level === "error") {
                return "down";
            }
            return level === "warning" ? "pending" : "neutral";
        },
    },
};
