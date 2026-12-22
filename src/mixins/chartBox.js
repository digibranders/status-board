/**
 * For a chart drawn in real pixels inside a scroll box: the component puts ref="box" on the box,
 * lays out in `boxWidth` and `labelPx`, and keeps the box scrolled to its newest (right) end.
 */
export default {
    data() {
        return {
            boxWidth: 0,
            // Font size of the chart's text, read from the box so the maths follows the app's type scale
            labelPx: 12,
        };
    },
    mounted() {
        this.measure();
        if (typeof ResizeObserver !== "undefined" && this.$refs.box) {
            this.boxObserver = new ResizeObserver(() => this.measure());
            this.boxObserver.observe(this.$refs.box);
        }
        this.$nextTick(this.scrollToEnd);
    },
    beforeUnmount() {
        this.boxObserver?.disconnect();
    },
    methods: {
        /**
         * Read the size of the box.
         * @returns {void}
         */
        measure() {
            const box = this.$refs.box;
            if (box) {
                this.boxWidth = box.clientWidth;
                this.labelPx = Number.parseFloat(getComputedStyle(box).fontSize) || 12;
            }
        },

        /**
         * Show the newest end of the chart, where a narrow screen needs it.
         * @returns {void}
         */
        scrollToEnd() {
            const box = this.$refs.box;
            if (box) {
                box.scrollLeft = box.scrollWidth;
            }
        },
    },
};
