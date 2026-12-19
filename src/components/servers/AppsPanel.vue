<template>
    <section class="ui-apps-panel">
        <div class="ui-apps-panel__header">
            <h2 class="ui-apps-panel__title">{{ $t("Apps") }}</h2>
        </div>

        <div v-if="loading" class="ui-apps-panel__skeletons">
            <Skeleton v-for="n in 3" :key="`app-skel-${n}`" height="3.75rem" />
        </div>

        <div v-else-if="error" class="ui-apps-panel__error" role="alert">
            <span class="ui-apps-panel__error-text">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ errorMessage }}
            </span>
            <AppButton size="sm" variant="secondary" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <div v-else-if="appList.length === 0" class="ui-apps-panel__empty">
            <EmptyState
                icon="folder-open"
                :title="$t('Apps')"
                :description="$t('No apps yet. Split this project into apps to see each service on its own.')"
            >
                <AppButton size="sm" variant="secondary" @click="$emit('edit-rules')">
                    <template #icon>
                        <font-awesome-icon icon="edit" aria-hidden="true" />
                    </template>
                    {{ $t("Edit rules") }}
                </AppButton>
            </EmptyState>
        </div>

        <div v-else class="ui-apps-panel__list">
            <div class="ui-apps-panel__col-head" aria-hidden="true">
                <span>{{ $t("App") }}</span>
                <span>{{ $t("CPU") }}</span>
                <span>{{ $t("Memory") }}</span>
                <span />
                <span />
            </div>

            <div
                v-for="app in appList"
                :key="app.id"
                class="ui-apps-panel__item"
            >
                <AppRow
                    :app="app"
                    :server-id="serverId"
                    :project-id="projectId"
                    selectable
                    :selected="isAppSelected(app.id)"
                    @select="toggleSelect"
                />
            </div>

            <div
                v-if="other"
                class="ui-apps-panel__item ui-apps-panel__item--other"
            >
                <button
                    type="button"
                    class="ui-apps-panel__other-btn"
                    :class="{ 'ui-apps-panel__other-btn--selected': selectedAppId === 'other' }"
                    :aria-pressed="String(selectedAppId === 'other')"
                    :aria-label="$t('serverFilterByOtherAria')"
                    @click="toggleSelect('other')"
                >
                    <div class="ui-apps-panel__other-identity">
                        <span class="ui-apps-panel__other-name">{{ $t("Other") }}</span>
                        <span class="ui-apps-panel__other-count">{{ otherWorkloadLabel }}</span>
                    </div>

                    <div class="ui-apps-panel__other-metrics">
                        <div class="ui-apps-panel__other-metric ui-apps-panel__other-metric--cpu">
                            <span class="ui-apps-panel__other-label">{{ $t("CPU") }}</span>
                            <ShareLine
                                :value="otherCpuLabel"
                                :server-pct="otherCpuServerPct"
                                :used-pct="otherCpuUsedPct"
                            />
                        </div>
                        <div class="ui-apps-panel__other-metric ui-apps-panel__other-metric--mem">
                            <span class="ui-apps-panel__other-label">{{ $t("Memory") }}</span>
                            <ShareLine
                                :value="otherMemLabel"
                                :server-pct="otherMemServerPct"
                                :used-pct="otherMemUsedPct"
                            />
                        </div>
                    </div>
                </button>
            </div>
        </div>
    </section>
</template>

<script>
import AppRow from "./AppRow.vue";
import ShareLine from "./ShareLine.vue";
import { formatBytes } from "../../util-servers";

export default {
    name: "AppsPanel",
    components: { AppRow, ShareLine },
    props: {
        apps: {
            type: Array,
            default: () => [],
        },
        other: {
            type: Object,
            default: null,
        },
        selectedAppId: {
            type: [ Number, String ],
            default: null,
        },
        serverId: {
            type: [ Number, String ],
            default: null,
        },
        projectId: {
            type: [ Number, String ],
            default: null,
        },
        loading: {
            type: Boolean,
            default: false,
        },
        error: {
            type: [ String, Boolean ],
            default: false,
        },
    },
    emits: [ "select", "edit-rules", "retry" ],
    computed: {
        /**
         * Guarded list of project apps.
         * @returns {Array<object>} Apps array
         */
        appList() {
            return Array.isArray(this.apps) ? this.apps : [];
        },

        /**
         * Message rendered in the error state.
         * @returns {string} Localized error message
         */
        errorMessage() {
            return typeof this.error === "string" && this.error
                ? this.error
                : this.$t("Failed to load apps");
        },

        /**
         * Localized workload count text for the Other row.
         * @returns {string} Workload count label
         */
        otherWorkloadLabel() {
            const count = Number.isFinite(this.other?.workloadCount) ? this.other.workloadCount : 0;
            if (count === 1) {
                return this.$t("serverAppWorkloadCountOne", { count });
            }
            return this.$t("serverAppWorkloadCount", { count });
        },

        /**
         * Formatted CPU usage for Other in cores.
         * @returns {string} Core count string
         */
        otherCpuLabel() {
            const value = this.other?.cpu;
            if (!Number.isFinite(value) || value <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = value / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },

        /**
         * Formatted memory usage for Other in binary units.
         * @returns {string} Byte string
         */
        otherMemLabel() {
            return formatBytes(this.other?.mem);
        },

        /**
         * Other CPU percent of server capacity, or null.
         * @returns {number|null} CPU percent of server
         */
        otherCpuServerPct() {
            return Number.isFinite(this.other?.cpuServerPct) ? this.other.cpuServerPct : null;
        },

        /**
         * Other memory percent of server capacity, or null.
         * @returns {number|null} Memory percent of server
         */
        otherMemServerPct() {
            return Number.isFinite(this.other?.memServerPct) ? this.other.memServerPct : null;
        },

        /**
         * Other CPU percent of what is in use, or null.
         * @returns {number|null} CPU percent of used
         */
        otherCpuUsedPct() {
            return Number.isFinite(this.other?.cpuUsedPct) ? this.other.cpuUsedPct : null;
        },

        /**
         * Other memory percent of what is in use, or null.
         * @returns {number|null} Memory percent of used
         */
        otherMemUsedPct() {
            return Number.isFinite(this.other?.memUsedPct) ? this.other.memUsedPct : null;
        },
    },
    methods: {
        /**
         * Return true when the given app id matches the currently selected filter.
         * @param {number|string} appId App id
         * @returns {boolean} True when selected
         */
        isAppSelected(appId) {
            return this.selectedAppId === appId;
        },

        /**
         * Toggle the selected app filter, clearing when clicking the active row.
         * @param {number|string} value App id or "other"
         * @returns {void}
         */
        toggleSelect(value) {
            if (this.selectedAppId === value) {
                this.$emit("select", null);
                return;
            }
            this.$emit("select", value);
        },
    },
};
</script>

<style scoped>
.ui-apps-panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
}

.ui-apps-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-apps-panel__title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-apps-panel__skeletons {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-apps-panel__error {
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

.ui-apps-panel__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-apps-panel__empty {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-apps-panel__list {
    --apps-grid-columns: minmax(11rem, 15rem) minmax(7.5rem, 1fr) minmax(7.5rem, 1fr) minmax(4rem, 5.5rem) 1.75rem;

    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    overflow: hidden;
}

.ui-apps-panel__col-head {
    display: grid;
    grid-template-columns: var(--apps-grid-columns);
    align-items: center;
    gap: 0 var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    background-color: var(--surface-base);
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-apps-panel__item {
    border-bottom: 1px solid var(--border-subtle);
}

.ui-apps-panel__item:last-child {
    border-bottom: 0;
}

.ui-apps-panel__item--other {
    background-color: var(--surface-base);
}

.ui-apps-panel__other-btn {
    display: grid;
    grid-template-columns: var(--apps-grid-columns);
    align-items: center;
    gap: var(--space-2) var(--space-3);
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-apps-panel__other-btn:hover {
    background-color: var(--surface-hover);
}

.ui-apps-panel__other-btn--selected {
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, var(--surface-raised));
    color: var(--text-primary);
}

.ui-apps-panel__other-btn--selected:hover {
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, var(--surface-raised));
}

.ui-apps-panel__other-btn:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-apps-panel__other-identity {
    grid-column: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-2);
    min-width: 0;
}

.ui-apps-panel__other-name {
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-apps-panel__other-count {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-apps-panel__other-metrics {
    display: contents;
}

.ui-apps-panel__other-metric {
    display: flex;
    flex-direction: column;
    gap: 0.0625rem;
    min-width: 0;
}

.ui-apps-panel__other-metric--cpu {
    grid-column: 2;
}

.ui-apps-panel__other-metric--mem {
    grid-column: 3;
}

.ui-apps-panel__other-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

@media (max-width: 640px) {
    .ui-apps-panel__col-head {
        display: none;
    }

    .ui-apps-panel__other-btn {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-apps-panel__other-metrics {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-2) var(--space-3);
        min-width: 0;
    }

    .ui-apps-panel__other-metric--cpu,
    .ui-apps-panel__other-metric--mem {
        grid-column: auto;
    }

    .ui-apps-panel__other-label {
        position: static;
        width: auto;
        height: auto;
        margin: 0;
        overflow: visible;
        clip: auto;
        font-size: var(--text-size-caption);
        color: var(--text-tertiary);
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-apps-panel__other-btn {
        transition: none;
    }
}
</style>
