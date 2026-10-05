<template>
    <span class="ui-dot" :class="`ui-dot--${resolvedState}`" role="img" :aria-label="label" />
</template>

<script>
const STATE_BY_STATUS = {
    0: "down",
    1: "up",
    2: "pending",
    3: "maintenance",
};

export default {
    name: "StatusDot",
    props: {
        /** Heartbeat status number: 0 down, 1 up, 2 pending, 3 maintenance. Ignored when `state` is set. */
        status: {
            type: Number,
            default: null,
        },
        /** Explicit state: up | down | pending | maintenance | paused | unknown */
        state: {
            type: String,
            default: "",
        },
    },
    computed: {
        resolvedState() {
            if (this.state) {
                return this.state;
            }
            return STATE_BY_STATUS[this.status] ?? "unknown";
        },
        label() {
            const labels = {
                up: this.$t("Up"),
                down: this.$t("Down"),
                pending: this.$t("Pending"),
                maintenance: this.$t("statusMaintenance"),
                paused: this.$t("Paused"),
                unknown: this.$t("Unknown"),
            };
            return labels[this.resolvedState];
        },
    },
};
</script>

<style scoped>
.ui-dot {
    display: inline-block;
    flex-shrink: 0;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: var(--radius-pill);
    background-color: var(--text-tertiary);
}

.ui-dot--up {
    background-color: var(--color-up);
}

.ui-dot--down {
    background-color: var(--color-down);
}

.ui-dot--pending {
    background-color: var(--color-pending);
}

.ui-dot--maintenance {
    background-color: var(--color-maintenance);
}

.ui-dot--paused {
    background-color: transparent;
    box-shadow: inset 0 0 0 1.5px var(--text-tertiary);
}
</style>
