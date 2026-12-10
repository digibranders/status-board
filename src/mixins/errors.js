/**
 * Calls and formatting shared by the error tracking pages.
 */
export default {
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
