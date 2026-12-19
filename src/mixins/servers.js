/**
 * Calls and formatting shared by the server monitoring pages.
 */
export default {
    methods: {
        /**
         * Call the server over Socket.IO, showing a toast when it refuses.
         * @param {string} event Socket event name
         * @param {...unknown} args Event arguments
         * @returns {Promise<object>} Server reply
         */
        callServers(event, ...args) {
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
         * Format a stored timestamp as a relative time string.
         * @param {string|number} time Stored timestamp
         * @returns {string} Relative time label
         */
        ago(time) {
            return time ? this.$root.toDayjs(time).fromNow() : "";
        },
    },
};
