<template>
    <teleport to="body">
        <div
            v-if="content"
            ref="tooltip"
            class="tooltip-wrapper"
            :style="tooltipStyle"
            :class="{ 'tooltip-above': position === 'above' }"
        >
            <div class="tooltip-content">
                <slot :content="content">
                    <!-- Default content if no slot provided -->
                    <div class="tooltip-status" :class="statusClass">
                        {{ statusText }}
                    </div>
                    <div class="tooltip-time">{{ timeText }}</div>
                    <div v-if="content?.msg" class="tooltip-message">{{ content.msg }}</div>
                </slot>
            </div>
            <div class="tooltip-arrow" :class="{ 'arrow-above': position === 'above' }"></div>
        </div>
    </teleport>
</template>

<script>
import { DOWN, UP, PENDING, MAINTENANCE } from "../util.ts";

export default {
    name: "Tooltip",
    props: {
        /** Whether tooltip is visible */
        visible: {
            type: Boolean,
            default: false,
        },
        /** Content object to display */
        content: {
            type: Object,
            default: null,
        },
        /** X position (viewport coordinates) */
        x: {
            type: Number,
            default: 0,
        },
        /** Y position (viewport coordinates) */
        y: {
            type: Number,
            default: 0,
        },
        /** Position relative to target element */
        position: {
            type: String,
            default: "below",
            validator: (value) => ["above", "below"].includes(value),
        },
    },
    computed: {
        tooltipStyle() {
            return {
                left: this.x + "px",
                top: this.y + "px",
            };
        },

        statusText() {
            if (!this.content || this.content === 0) {
                return this.$t("Unknown");
            }

            switch (this.content.status) {
                case DOWN:
                    return this.$t("Down");
                case UP:
                    return this.$t("Up");
                case PENDING:
                    return this.$t("Pending");
                case MAINTENANCE:
                    return this.$t("Maintenance");
                default:
                    return this.$t("Unknown");
            }
        },

        statusClass() {
            if (!this.content || this.content === 0) {
                return "status-empty";
            }

            switch (this.content.status) {
                case DOWN:
                    return "status-down";
                case UP:
                    return "status-up";
                case PENDING:
                    return "status-pending";
                case MAINTENANCE:
                    return "status-maintenance";
                default:
                    return "status-unknown";
            }
        },

        timeText() {
            if (!this.content || this.content === 0) {
                return "";
            }
            return this.$root.datetime(this.content.time);
        },
    },
};
</script>

<style scoped>
.tooltip-wrapper {
    position: fixed;
    z-index: 80;
    pointer-events: none;
    transform: translateX(-50%);
    animation: tooltip-fade-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.tooltip-wrapper.tooltip-above {
    transform: translateX(-50%) translateY(-8px);
}

.tooltip-wrapper.tooltip-above .tooltip-content::before {
    top: auto;
    bottom: -1px;
}

.tooltip-content {
    background: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-radius: var(--radius-control);
    padding: 8px 12px;
    /* stylelint-disable color-function-notation -- hsl() fed by the --shadow-color channel triplet token */
    box-shadow:
        0 1px 1px hsl(var(--shadow-color) / 0.06),
        0 8px 24px -4px hsl(var(--shadow-color) / 0.35),
        0 2px 8px -2px hsl(var(--shadow-color) / 0.25);
    /* stylelint-enable color-function-notation */
    min-width: 120px;
    text-align: center;
    position: relative;
}

.tooltip-content::before {
    content: "";
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: 14px;
    height: 2px;
    background: var(--surface-overlay);
    top: -1px;
}

.tooltip-status {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.tooltip-status.status-up {
    color: var(--color-up);
}

.tooltip-status.status-down {
    color: var(--color-down);
}

.tooltip-status.status-pending {
    color: var(--color-pending);
}

.tooltip-status.status-maintenance {
    color: var(--color-maintenance);
}

.tooltip-status.status-empty {
    color: var(--text-secondary);
}

.tooltip-time {
    color: var(--text-secondary);
    font-size: 12px;
    margin-bottom: 2px;
}

.tooltip-message {
    color: var(--text-primary);
    font-size: 12px;
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px solid var(--border-subtle);
}

.tooltip-arrow {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: 12px;
    height: 6px;
    overflow: hidden;
    top: -6px;
}

.tooltip-arrow::before {
    content: "";
    position: absolute;
    left: 50%;
    top: 100%;
    transform: translateX(-50%) translateY(-50%) rotate(45deg);
    width: 8px;
    height: 8px;
    background: var(--surface-overlay);
    border: 1px solid var(--border-overlay);
    border-bottom: none;
    border-right: none;
}

.tooltip-arrow.arrow-above {
    top: auto;
    bottom: -6px;
}

.tooltip-arrow.arrow-above::before {
    top: 0%;
    transform: translateX(-50%) translateY(-50%) rotate(225deg);
    border: 1px solid var(--border-overlay);
    border-bottom: none;
    border-right: none;
}

@keyframes tooltip-fade-in {
    from {
        opacity: 0;
        transform: translateX(-50%) translateY(4px);
    }

    to {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
    }
}

@media (prefers-reduced-motion: reduce) {
    .tooltip-wrapper {
        animation: none !important;
    }
}
</style>
