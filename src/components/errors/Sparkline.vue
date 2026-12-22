<template>
    <svg
        class="ui-spark"
        :viewBox="`0 0 ${Math.max(1, points.length) * 4} 24`"
        preserveAspectRatio="none"
        role="img"
        :aria-label="label"
    >
        <title>{{ label }}</title>
        <rect
            v-for="(value, index) in points"
            :key="index"
            :x="index * 4 + 0.5"
            :y="24 - height(value)"
            width="3"
            :height="height(value)"
            :class="{ 'ui-spark__empty': value === 0 }"
        />
        <line
            v-for="marker in markers"
            :key="marker.version"
            class="ui-spark__marker"
            :x1="marker.index * 4"
            :x2="marker.index * 4"
            y1="0"
            y2="24"
        >
            <title>{{ marker.version }}</title>
        </line>
    </svg>
</template>

<script>
export default {
    props: {
        points: {
            type: Array,
            default: () => [],
        },
        label: {
            type: String,
            default: "",
        },
        /** Releases as { index, version }, drawn in front of the bar they belong to */
        markers: {
            type: Array,
            default: () => [],
        },
    },
    computed: {
        peak() {
            return Math.max(1, ...this.points);
        },
    },
    methods: {
        height(value) {
            return value === 0 ? 1 : Math.max(2, (value / this.peak) * 24);
        },
    },
};
</script>

<style scoped>
.ui-spark {
    display: block;
    width: 100%;
    height: 2rem;
    fill: var(--color-accent-400);
}

.ui-spark__marker {
    stroke: var(--text-tertiary);
    stroke-width: 1px;
    stroke-dasharray: 3 2;
    vector-effect: non-scaling-stroke;
}

.ui-spark__empty {
    fill: var(--border-default);
}
</style>
