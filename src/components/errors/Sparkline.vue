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

.ui-spark__empty {
    fill: var(--border-default);
}
</style>
