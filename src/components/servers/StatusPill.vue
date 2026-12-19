<template>
    <span class="ui-status-pill" :class="`ui-status-pill--${normalizedStatus}`">
        <font-awesome-icon class="ui-status-pill__icon" :icon="iconName" aria-hidden="true" />
        <span class="ui-status-pill__text">{{ label }}</span>
    </span>
</template>

<script>
const STATUS_MAP = {
    up: {
        icon: "check-circle",
        labelKey: "Up",
    },
    degraded: {
        icon: "exclamation-triangle",
        labelKey: "Degraded",
    },
    down: {
        icon: "times-circle",
        labelKey: "Down",
    },
    unknown: {
        icon: "question-circle",
        labelKey: "Unknown",
    },
    maintenance: {
        icon: "wrench",
        labelKey: "Maintenance",
    },
};

export default {
    name: "StatusPill",
    props: {
        status: {
            type: String,
            default: "unknown",
            validator: (value) => Object.prototype.hasOwnProperty.call(STATUS_MAP, value),
        },
    },
    computed: {
        /**
         * Status key guaranteed to exist in STATUS_MAP.
         * @returns {string} Normalized status key
         */
        normalizedStatus() {
            return STATUS_MAP[this.status] ? this.status : "unknown";
        },

        /**
         * Font Awesome icon name matching the status.
         * @returns {string} Registered icon name
         */
        iconName() {
            return STATUS_MAP[this.normalizedStatus].icon;
        },

        /**
         * Translated status label text.
         * @returns {string} Localized label
         */
        label() {
            return this.$t(STATUS_MAP[this.normalizedStatus].labelKey);
        },
    },
};
</script>

<style scoped>
.ui-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.1875rem 0.625rem;
    border: 1px solid color-mix(in srgb, var(--pill-color, var(--text-tertiary)) 30%, transparent);
    border-radius: var(--radius-pill);
    background-color: color-mix(in srgb, var(--pill-color, var(--text-tertiary)) 12%, var(--surface-raised));
    color: color-mix(in srgb, var(--pill-color, var(--text-secondary)) 72%, var(--text-primary));
    font-size: var(--text-size-caption);
    font-weight: 500;
    line-height: 1.25;
    white-space: nowrap;
}

.ui-status-pill__icon {
    font-size: 0.75rem;
    flex-shrink: 0;
}

.ui-status-pill--up {
    --pill-color: var(--color-up);
}

.ui-status-pill--degraded {
    --pill-color: var(--color-pending);
}

.ui-status-pill--down {
    --pill-color: var(--color-down);
}

.ui-status-pill--maintenance {
    --pill-color: var(--color-maintenance);
}

.ui-status-pill--unknown {
    --pill-color: var(--text-secondary);
}
</style>
