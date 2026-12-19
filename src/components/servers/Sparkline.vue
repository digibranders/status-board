<template>
    <svg
        class="ui-sparkline"
        :class="`ui-sparkline--${tone}`"
        :style="{ height: `${height}px` }"
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        role="img"
        :aria-label="label || undefined"
    >
        <title v-if="label">{{ label }}</title>
        <line
            v-if="!hasLine"
            class="ui-sparkline__baseline"
            x1="0"
            y1="16"
            x2="100"
            y2="16"
            vector-effect="non-scaling-stroke"
        />
        <template v-else>
            <polygon class="ui-sparkline__area" :points="areaPoints" />
            <polyline
                class="ui-sparkline__line"
                :points="linePoints"
                vector-effect="non-scaling-stroke"
            />
        </template>
    </svg>
</template>

<script>
export default {
    name: "Sparkline",
    props: {
        points: {
            type: Array,
            default: () => [],
        },
        height: {
            type: Number,
            default: 32,
        },
        tone: {
            type: String,
            default: "neutral",
            validator: (value) => [ "neutral", "warn", "down" ].includes(value),
        },
        label: {
            type: String,
            default: "",
        },
    },
    computed: {
        /**
         * Numeric points filtered to finite values.
         * @returns {number[]} Valid numeric points
         */
        cleanPoints() {
            if (!Array.isArray(this.points)) {
                return [];
            }
            return this.points.filter((v) => Number.isFinite(v));
        },

        /**
         * True when there are enough points to draw a sparkline.
         * @returns {boolean} Whether to render the polyline
         */
        hasLine() {
            return this.cleanPoints.length >= 2;
        },

        /**
         * SVG polyline point string scaled into the 100x32 viewBox.
         * @returns {string} Polyline coordinates
         */
        linePoints() {
            const pts = this.cleanPoints;
            if (pts.length < 2) {
                return "";
            }
            const min = Math.min(...pts);
            const max = Math.max(...pts);
            const span = max - min;
            const padTop = 3;
            const padBottom = 3;
            const usable = 32 - padTop - padBottom;
            return pts
                .map((val, i) => {
                    const x = (i / (pts.length - 1)) * 100;
                    const ratio = span === 0 ? 0.5 : (val - min) / span;
                    const y = padTop + (1 - ratio) * usable;
                    return `${x.toFixed(2)},${y.toFixed(2)}`;
                })
                .join(" ");
        },

        /**
         * SVG polygon point string closing the line down to the bottom edge.
         * @returns {string} Area polygon coordinates
         */
        areaPoints() {
            if (!this.linePoints) {
                return "";
            }
            return `0,32 ${this.linePoints} 100,32`;
        },
    },
};
</script>

<style scoped>
.ui-sparkline {
    display: block;
    width: 100%;
    overflow: visible;
    color: var(--color-accent-500);
}

.ui-sparkline--neutral {
    color: var(--color-accent-500);
}

.ui-sparkline--warn {
    color: var(--color-pending);
}

.ui-sparkline--down {
    color: var(--color-down);
}

.ui-sparkline__line {
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.5px;
    stroke-linejoin: round;
    stroke-linecap: round;
}

.ui-sparkline__area {
    fill: currentcolor;
    fill-opacity: 0.12;
}

.ui-sparkline__baseline {
    stroke: var(--border-strong);
    stroke-width: 1.5px;
    stroke-dasharray: 4 3;
}
</style>
