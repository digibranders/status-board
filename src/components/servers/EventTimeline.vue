<template>
    <div class="ui-event-timeline">
        <div v-if="loading" class="ui-event-timeline__skeletons">
            <Skeleton width="6rem" height="0.875rem" />
            <Skeleton v-for="n in 4" :key="`ev-skel-${n}`" height="2.75rem" />
        </div>

        <div v-else-if="error" class="ui-event-timeline__error" role="alert">
            <span class="ui-event-timeline__error-text">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ errorMessage }}
            </span>
            <AppButton size="sm" variant="secondary" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <EmptyState
            v-else-if="groupedDays.length === 0"
            icon="clock"
            :title="$t('No events in the last 30 days')"
            :description="$t('serverNoEventsText')"
        />

        <div v-else class="ui-event-timeline__groups">
            <section
                v-for="group in groupedDays"
                :key="group.label"
                class="ui-event-timeline__group"
            >
                <h3 class="ui-event-timeline__day">{{ formatDayLabel(group.label) }}</h3>
                <ul class="ui-event-timeline__list">
                    <li
                        v-for="event in group.events"
                        :key="event.id || `${event.kind}-${event.ts}-${event.detail}`"
                        class="ui-event-timeline__row"
                    >
                        <span
                            class="ui-event-timeline__kind"
                            :class="`ui-event-timeline__kind--${kindTone(event.kind)}`"
                        >
                            <font-awesome-icon
                                class="ui-event-timeline__icon"
                                :icon="kindIcon(event.kind)"
                                aria-hidden="true"
                            />
                            <span class="ui-event-timeline__kind-label">{{ kindLabel(event.kind) }}</span>
                        </span>

                        <span class="ui-event-timeline__detail">
                            <span v-if="eventAppName(event)" class="ui-event-timeline__app">{{ eventAppName(event) }}</span>
                            <span>{{ event.detail || "" }}</span>
                        </span>

                        <time
                            class="ui-event-timeline__time"
                            :datetime="isoTime(event.ts)"
                            :title="fullTime(event.ts)"
                        >
                            {{ shortTime(event.ts) }}
                        </time>
                    </li>
                </ul>
            </section>
        </div>
    </div>
</template>

<script>
import { groupEventsByDay } from "../../util-servers";

const KIND_META = {
    restart: {
        icon: "redo",
        labelKey: "Restarted",
        tone: "warn",
    },
    oom: {
        icon: "exclamation-triangle",
        labelKey: "Out of memory kill",
        tone: "down",
    },
    reboot: {
        icon: "redo",
        labelKey: "Rebooted",
        tone: "warn",
    },
    upgrade: {
        icon: "arrow-alt-circle-up",
        labelKey: "Software updated",
        tone: "neutral",
    },
    failed: {
        icon: "exclamation-triangle",
        labelKey: "Service failed",
        tone: "down",
    },
    status: {
        icon: "exchange-alt",
        labelKey: "Status changed",
        tone: "neutral",
    },
    agent_up: {
        icon: "arrow-alt-circle-up",
        labelKey: "Agent back",
        tone: "ok",
    },
    agent_down: {
        icon: "arrow-alt-circle-down",
        labelKey: "Agent silent",
        tone: "down",
    },
};

/**
 * Convert an epoch timestamp in seconds or milliseconds to milliseconds.
 * @param {number} ts Epoch timestamp
 * @returns {number|null} Timestamp in milliseconds or null when invalid
 */
function toEpochMs(ts) {
    if (!Number.isFinite(ts)) {
        return null;
    }
    return Math.abs(ts) < 1e12 ? ts * 1000 : ts;
}

export default {
    name: "EventTimeline",
    props: {
        events: {
            type: Array,
            default: () => [],
        },
        loading: {
            type: Boolean,
            default: false,
        },
        error: {
            type: [ String, Boolean ],
            default: false,
        },
        appNames: {
            type: Object,
            default: null,
        },
    },
    emits: [ "retry" ],
    computed: {
        /**
         * Events grouped newest first by local calendar day.
         * @returns {Array<{label: string, events: Array<object>}>} Grouped events
         */
        groupedDays() {
            return groupEventsByDay(this.events);
        },

        /**
         * Message displayed in the error state.
         * @returns {string} Localized error text
         */
        errorMessage() {
            return typeof this.error === "string" && this.error
                ? this.error
                : this.$t("Failed to load events");
        },
    },
    methods: {
        /**
         * Localize relative day labels ("Today", "Yesterday") while leaving date strings intact.
         * @param {string} label Raw day label from groupEventsByDay
         * @returns {string} Display label
         */
        formatDayLabel(label) {
            if (label === "Today" || label === "Yesterday") {
                return this.$t(label);
            }
            return label;
        },

        /**
         * Return metadata for a known event kind.
         * @param {string} kind Event kind string
         * @returns {{icon: string, labelKey: string, tone: string}|null} Kind metadata
         */
        kindMeta(kind) {
            return Object.prototype.hasOwnProperty.call(KIND_META, kind) ? KIND_META[kind] : null;
        },

        /**
         * Font Awesome icon name for an event kind.
         * @param {string} kind Event kind string
         * @returns {string} Registered icon name
         */
        kindIcon(kind) {
            return this.kindMeta(kind)?.icon || "info-circle";
        },

        /**
         * Translated label for an event kind.
         * @param {string} kind Event kind string
         * @returns {string} Localized kind label
         */
        kindLabel(kind) {
            const meta = this.kindMeta(kind);
            return meta ? this.$t(meta.labelKey) : String(kind || "");
        },

        /**
         * Visual tone class suffix for an event kind.
         * @param {string} kind Event kind string
         * @returns {"ok"|"warn"|"down"|"neutral"} Tone key
         */
        kindTone(kind) {
            return this.kindMeta(kind)?.tone || "neutral";
        },

        /**
         * Look up the display name for an event's appId from the optional appNames map.
         * @param {object} event Event item
         * @returns {string} App name or empty string
         */
        eventAppName(event) {
            const id = event?.appId;
            if (id === null || id === undefined || !this.appNames || typeof this.appNames !== "object") {
                return "";
            }
            if (!Object.prototype.hasOwnProperty.call(this.appNames, id)) {
                return "";
            }
            const name = this.appNames[id];
            return typeof name === "string" ? name : "";
        },

        /**
         * Format an epoch timestamp as short local clock time (HH:MM:SS).
         * @param {number} ts Epoch timestamp in seconds or milliseconds
         * @returns {string} Clock time string
         */
        shortTime(ts) {
            const ms = toEpochMs(ts);
            if (ms === null) {
                return "";
            }
            return new Date(ms).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
            });
        },

        /**
         * Format an epoch timestamp as full local date and time for title tooltips.
         * @param {number} ts Epoch timestamp in seconds or milliseconds
         * @returns {string} Full timestamp text
         */
        fullTime(ts) {
            const ms = toEpochMs(ts);
            if (ms === null) {
                return "";
            }
            return new Date(ms).toLocaleString();
        },

        /**
         * Convert an epoch timestamp to ISO-8601 format for the datetime attribute.
         * @param {number} ts Epoch timestamp in seconds or milliseconds
         * @returns {string|undefined} ISO string
         */
        isoTime(ts) {
            const ms = toEpochMs(ts);
            return ms === null ? undefined : new Date(ms).toISOString();
        },
    },
};
</script>

<style scoped>
.ui-event-timeline {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-event-timeline__skeletons {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-event-timeline__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid color-mix(in srgb, var(--color-down) 35%, transparent);
    border-radius: var(--radius-panel);
    background-color: color-mix(in srgb, var(--color-down) 8%, var(--surface-raised));
    font-size: var(--text-size-body-sm);
}

.ui-event-timeline__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-event-timeline__groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
}

.ui-event-timeline__group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-event-timeline__day {
    margin: 0;
    font-size: var(--text-size-caption);
    font-weight: 600;
    color: var(--text-tertiary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.ui-event-timeline__list {
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-event-timeline__row {
    display: grid;
    grid-template-columns: minmax(11rem, auto) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-body-sm);
}

.ui-event-timeline__row:last-child {
    border-bottom: 0;
}

.ui-event-timeline__kind {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 500;
    white-space: nowrap;
}

.ui-event-timeline__icon {
    width: 0.875rem;
    flex-shrink: 0;
    font-size: 0.8125rem;
}

.ui-event-timeline__kind--ok {
    color: var(--color-up);
}

.ui-event-timeline__kind--warn {
    color: var(--color-pending);
}

.ui-event-timeline__kind--down {
    color: var(--color-down);
}

.ui-event-timeline__kind--neutral {
    color: var(--text-secondary);
}

.ui-event-timeline__kind-label {
    color: var(--text-primary);
}

.ui-event-timeline__detail {
    min-width: 0;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-event-timeline__app {
    margin-right: var(--space-2);
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-event-timeline__time {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
    white-space: nowrap;
}

@media (max-width: 640px) {
    .ui-event-timeline__row {
        grid-template-columns: minmax(0, 1fr) auto;
        padding: var(--space-3);
    }

    .ui-event-timeline__detail {
        grid-column: 1 / -1;
        order: 3;
    }
}
</style>
