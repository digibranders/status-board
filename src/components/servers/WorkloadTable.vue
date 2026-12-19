<template>
    <div class="ui-workload-table">
        <div v-if="loading" class="ui-workload-table__skeletons">
            <Skeleton v-for="n in 4" :key="`wl-skel-${n}`" height="2.75rem" />
        </div>

        <div v-else-if="error" class="ui-workload-table__error" role="alert">
            <span class="ui-workload-table__error-text">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ errorMessage }}
            </span>
            <AppButton size="sm" variant="secondary" @click="$emit('retry')">
                {{ $t("Try again") }}
            </AppButton>
        </div>

        <EmptyState
            v-else-if="sortedWorkloads.length === 0"
            icon="list"
            :title="$t('No workloads matched yet')"
            :description="$t('serverNoWorkloadsText')"
        />

        <div v-else class="ui-workload-table__wrap">
            <table class="ui-workload-table__table">
                <thead>
                    <tr>
                        <th
                            v-for="col in columns"
                            :key="col.key"
                            scope="col"
                            class="ui-workload-table__th"
                            :class="{
                                'ui-workload-table__th--sticky': col.key === 'name',
                                'ui-workload-table__th--num': col.numeric,
                            }"
                            :aria-sort="ariaSort(col.key)"
                        >
                            <button
                                type="button"
                                class="ui-workload-table__sort"
                                :class="{ 'ui-workload-table__sort--num': col.numeric }"
                                @click="toggleSort(col.key)"
                            >
                                <span>{{ col.label }}</span>
                                <font-awesome-icon
                                    class="ui-workload-table__sort-icon"
                                    :class="{ 'ui-workload-table__sort-icon--active': sortKey === col.key }"
                                    :icon="sortIcon(col.key)"
                                    aria-hidden="true"
                                />
                            </button>
                        </th>
                        <th scope="col" class="ui-workload-table__th ui-workload-table__th--actions">
                            {{ $t("Actions") }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="row in sortedWorkloads"
                        :key="row.key || `${row.kind}-${row.name}`"
                        class="ui-workload-table__row"
                    >
                        <td class="ui-workload-table__td ui-workload-table__td--sticky ui-workload-table__name">
                            {{ row.name }}
                        </td>
                        <td class="ui-workload-table__td">
                            <AppBadge variant="neutral">{{ kindLabel(row.kind) }}</AppBadge>
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__user">
                            {{ row.user || "-" }}
                        </td>
                        <td class="ui-workload-table__td">
                            <span
                                class="ui-workload-table__state"
                                :class="`ui-workload-table__state--${stateTone(row.state)}`"
                            >
                                <font-awesome-icon :icon="stateIcon(row.state)" aria-hidden="true" />
                                <span>{{ stateLabel(row.state) }}</span>
                            </span>
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__td--num ui-workload-table__mono">
                            {{ formatCores(row.cpu) }}
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__td--num ui-workload-table__mono">
                            {{ formatPct(row.cpuServerPct) }}
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__td--num ui-workload-table__mono">
                            {{ formatBytes(row.mem) }}
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__td--num ui-workload-table__mono">
                            {{ formatPct(row.memServerPct) }}
                        </td>
                        <td class="ui-workload-table__td ui-workload-table__td--actions">
                            <AppButton
                                v-if="row.required"
                                size="sm"
                                variant="ghost"
                                @click="requestRetire(row)"
                            >
                                {{ $t("Stop requiring this") }}
                            </AppButton>
                            <span v-else class="ui-workload-table__not-required">
                                {{ $t("Not required") }}
                            </span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <AppDialog
            :model-value="confirmOpen"
            size="sm"
            @update:model-value="onConfirmToggle"
        >
            <template #title>{{ $t("Retire workload") }}</template>
            <template #description>
                {{ pendingWorkload ? $t("serverRetireWorkloadName", { name: pendingWorkload.name }) : "" }}
            </template>

            <p class="ui-workload-table__confirm-text">
                {{ $t("serverRetireWorkloadConfirm") }}
            </p>

            <template #footer>
                <AppButton variant="secondary" @click="onConfirmToggle(false)">
                    {{ $t("Cancel") }}
                </AppButton>
                <AppButton variant="danger" @click="confirmRetire">
                    {{ $t("Retire") }}
                </AppButton>
            </template>
        </AppDialog>
    </div>
</template>

<script>
import { formatBytes, formatPct } from "../../util-servers";

const NUMERIC_SORT_KEYS = [ "cpu", "mem", "cpuServerPct", "memServerPct" ];

const STATE_META = {
    running: {
        icon: "check-circle",
        labelKey: "Running",
        tone: "ok",
    },
    failed: {
        icon: "times-circle",
        labelKey: "Failed",
        tone: "down",
    },
    stopped: {
        icon: "pause",
        labelKey: "Stopped",
        tone: "neutral",
    },
};

const KIND_KEYS = {
    systemd: "serverKindSystemd",
    docker: "serverKindDocker",
    podman: "serverKindPodman",
    process: "serverKindProcess",
};

export default {
    name: "WorkloadTable",
    props: {
        workloads: {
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
    },
    emits: [ "retire", "retry" ],
    data() {
        return {
            sortKey: "name",
            sortDir: "asc",
            confirmOpen: false,
            pendingWorkload: null,
        };
    },
    computed: {
        /**
         * Column definitions for sortable headers.
         * @returns {Array<{key: string, label: string, numeric?: boolean}>} Columns list
         */
        columns() {
            return [
                { key: "name", label: this.$t("Name") },
                { key: "kind", label: this.$t("Kind") },
                { key: "user", label: this.$t("User") },
                { key: "state", label: this.$t("State") },
                { key: "cpu", label: this.$t("CPU"), numeric: true },
                { key: "cpuServerPct", label: this.$t("CPU % of server"), numeric: true },
                { key: "mem", label: this.$t("Memory"), numeric: true },
                { key: "memServerPct", label: this.$t("Memory % of server"), numeric: true },
            ];
        },

        /**
         * Error message shown when loading fails.
         * @returns {string} Localized error text
         */
        errorMessage() {
            return typeof this.error === "string" && this.error
                ? this.error
                : this.$t("Failed to load workloads");
        },

        /**
         * Workloads sorted by the active column and direction.
         * @returns {Array<object>} Sorted copy of workloads
         */
        sortedWorkloads() {
            if (!Array.isArray(this.workloads)) {
                return [];
            }
            const factor = this.sortDir === "desc" ? -1 : 1;
            const key = this.sortKey;

            return this.workloads.slice().sort((a, b) => {
                if (NUMERIC_SORT_KEYS.includes(key)) {
                    const numA = Number.isFinite(a?.[key]) ? a[key] : -1;
                    const numB = Number.isFinite(b?.[key]) ? b[key] : -1;
                    if (numA !== numB) {
                        return (numA - numB) * factor;
                    }
                    return String(a?.name || "").localeCompare(String(b?.name || ""));
                }
                const strA = String(a?.[key] || "");
                const strB = String(b?.[key] || "");
                const diff = strA.localeCompare(strB);
                if (diff !== 0) {
                    return diff * factor;
                }
                return String(a?.name || "").localeCompare(String(b?.name || ""));
            });
        },
    },
    methods: {
        formatBytes,
        formatPct,

        /**
         * Format CPU millicores as a compact core count label matching StackedUsageChart.
         * @param {number} millicores CPU usage in millicores
         * @returns {string} Localized core count
         */
        formatCores(millicores) {
            if (!Number.isFinite(millicores) || millicores <= 0) {
                return this.$t("serverCores", { count: "0" });
            }
            const cores = millicores / 1000;
            const formatted = cores < 1 ? cores.toFixed(2) : cores.toFixed(1);
            if (formatted === "1.0") {
                return this.$t("serverCoresOne", { count: "1" });
            }
            return this.$t("serverCores", { count: formatted });
        },

        /**
         * Toggle sorting for a column header button.
         * @param {string} key Column property key
         * @returns {void}
         */
        toggleSort(key) {
            if (this.sortKey === key) {
                this.sortDir = this.sortDir === "asc" ? "desc" : "asc";
                return;
            }
            this.sortKey = key;
            this.sortDir = NUMERIC_SORT_KEYS.includes(key) ? "desc" : "asc";
        },

        /**
         * Return aria-sort value for a column header.
         * @param {string} key Column property key
         * @returns {"ascending"|"descending"|"none"} ARIA sort attribute value
         */
        ariaSort(key) {
            if (this.sortKey !== key) {
                return "none";
            }
            return this.sortDir === "asc" ? "ascending" : "descending";
        },

        /**
         * Font Awesome icon name representing sort state.
         * @param {string} key Column property key
         * @returns {string} Registered icon name
         */
        sortIcon(key) {
            if (this.sortKey !== key) {
                return "arrows-alt-v";
            }
            return this.sortDir === "asc" ? "chevron-up" : "chevron-down";
        },

        /**
         * Translated label for a workload kind badge.
         * @param {string} kind Workload kind string
         * @returns {string} Display label
         */
        kindLabel(kind) {
            const translationKey = KIND_KEYS[kind];
            return translationKey ? this.$t(translationKey) : String(kind || "-");
        },

        /**
         * Metadata object for a workload state.
         * @param {string} state Workload state
         * @returns {{icon: string, labelKey: string, tone: string}} State metadata
         */
        stateMeta(state) {
            return Object.prototype.hasOwnProperty.call(STATE_META, state)
                ? STATE_META[state]
                : { icon: "question-circle", labelKey: "serverWorkloadStateUnknown", tone: "neutral" };
        },

        /**
         * Font Awesome icon name for a workload state.
         * @param {string} state Workload state
         * @returns {string} Registered icon name
         */
        stateIcon(state) {
            return this.stateMeta(state).icon;
        },

        /**
         * Translated label for a workload state.
         * @param {string} state Workload state
         * @returns {string} State label
         */
        stateLabel(state) {
            return this.$t(this.stateMeta(state).labelKey);
        },

        /**
         * Tone suffix for a workload state indicator.
         * @param {string} state Workload state
         * @returns {"ok"|"down"|"neutral"} Tone key
         */
        stateTone(state) {
            return this.stateMeta(state).tone;
        },

        /**
         * Open the confirmation dialog to stop requiring a workload.
         * @param {object} workload Row object
         * @returns {void}
         */
        requestRetire(workload) {
            this.pendingWorkload = workload;
            this.confirmOpen = true;
        },

        /**
         * Handle confirm dialog open/close and reset pending workload when dismissed.
         * @param {boolean} open Desired open state
         * @returns {void}
         */
        onConfirmToggle(open) {
            this.confirmOpen = open;
            if (!open) {
                this.pendingWorkload = null;
            }
        },

        /**
         * Emit retire with the confirmed workload key and close the dialog.
         * @returns {void}
         */
        confirmRetire() {
            const key = this.pendingWorkload?.key;
            this.confirmOpen = false;
            this.pendingWorkload = null;
            if (key != null) {
                this.$emit("retire", key);
            }
        },
    },
};
</script>

<style scoped>
.ui-workload-table {
    min-width: 0;
}

.ui-workload-table__skeletons {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-workload-table__error {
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

.ui-workload-table__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-workload-table__wrap {
    width: 100%;
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    -webkit-overflow-scrolling: touch;
}

.ui-workload-table__table {
    width: 100%;
    min-width: 54rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-workload-table__th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    background-color: var(--surface-base);
    font-size: var(--text-size-caption);
    font-weight: 600;
    color: var(--text-secondary);
    text-align: left;
    white-space: nowrap;
}

.ui-workload-table__th--num {
    text-align: right;
}

.ui-workload-table__th--actions {
    text-align: right;
}

.ui-workload-table__th--sticky {
    position: sticky;
    left: 0;
    z-index: 2;
    background-color: var(--surface-base);
    box-shadow: 1px 0 0 var(--border-subtle);
}

.ui-workload-table__sort {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
}

.ui-workload-table__sort--num {
    justify-content: flex-end;
    margin-left: auto;
}

.ui-workload-table__sort:hover {
    color: var(--text-primary);
}

.ui-workload-table__sort:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-workload-table__sort-icon {
    font-size: 0.6875rem;
    color: var(--text-tertiary);
}

.ui-workload-table__sort-icon--active {
    color: var(--color-accent-500);
}

.ui-workload-table__row:hover .ui-workload-table__td {
    background-color: var(--surface-hover);
}

.ui-workload-table__td {
    padding: var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    color: var(--text-primary);
    vertical-align: middle;
}

.ui-workload-table__row:last-child .ui-workload-table__td {
    border-bottom: 0;
}

.ui-workload-table__td--sticky {
    position: sticky;
    left: 0;
    z-index: 1;
    background-color: var(--surface-raised);
    box-shadow: 1px 0 0 var(--border-subtle);
}

.ui-workload-table__name {
    max-width: 18rem;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
}

.ui-workload-table__user {
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-workload-table__state {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    white-space: nowrap;
}

.ui-workload-table__state--ok {
    color: var(--color-up);
}

.ui-workload-table__state--down {
    color: var(--color-down);
}

.ui-workload-table__state--neutral {
    color: var(--text-secondary);
}

.ui-workload-table__td--num {
    text-align: right;
    white-space: nowrap;
}

.ui-workload-table__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-workload-table__td--actions {
    text-align: right;
    white-space: nowrap;
}

.ui-workload-table__not-required {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-workload-table__confirm-text {
    margin: 0;
    font-size: var(--text-size-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
}
</style>
