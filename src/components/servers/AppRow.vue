<template>
    <div
        class="ui-app-row"
        :class="{
            'ui-app-row--compact': compact,
            'ui-app-row--selectable': selectable,
            'ui-app-row--selected': selected,
            'ui-app-row--has-link': Boolean(safeUrl),
        }"
    >
        <component
            :is="selectable ? 'button' : 'div'"
            :type="selectable ? 'button' : undefined"
            class="ui-app-row__main"
            :aria-pressed="selectable ? String(selected) : undefined"
            :aria-label="selectable ? filterAriaLabel : undefined"
            @click="onMainClick"
        >
            <div class="ui-app-row__identity">
                <span
                    class="ui-app-row__status"
                    :class="`ui-app-row__status--${normalizedStatus}`"
                >
                    <font-awesome-icon
                        class="ui-app-row__status-icon"
                        :icon="statusIcon"
                        aria-hidden="true"
                    />
                    <span :class="compact ? 'ui-app-row__sr-only' : 'ui-app-row__status-text'">
                        {{ statusLabel }}
                    </span>
                </span>

                <span class="ui-app-row__name-group">
                    <span class="ui-app-row__name">{{ app.name }}</span>
                    <span v-if="instanceCount > 1" class="ui-app-row__instances">
                        {{ $t("serverAppInstances", { count: instanceCount }) }}
                    </span>
                </span>
            </div>

            <div class="ui-app-row__metrics">
                <div class="ui-app-row__metric ui-app-row__metric--cpu">
                    <span class="ui-app-row__metric-label">{{ $t("CPU") }}</span>
                    <ShareLine
                        :value="cpuLabel"
                        :server-pct="cpuServerPct"
                        :used-pct="compact ? null : cpuUsedPct"
                    />
                </div>
                <div class="ui-app-row__metric ui-app-row__metric--mem">
                    <span class="ui-app-row__metric-label">{{ $t("Memory") }}</span>
                    <ShareLine
                        :value="memLabel"
                        :server-pct="memServerPct"
                        :used-pct="compact ? null : memUsedPct"
                    />
                </div>
            </div>

            <div v-if="!compact" class="ui-app-row__spark">
                <Sparkline
                    :points="sparkPoints"
                    :height="28"
                    :tone="sparkTone"
                    :label="sparkLabel"
                />
            </div>

            <div class="ui-app-row__bar-wrap" :aria-hidden="true">
                <span class="ui-app-row__bar-track">
                    <span
                        class="ui-app-row__bar-fill"
                        :class="`ui-app-row__bar-fill--${shareTone}`"
                        :style="{ width: `${barWidth}%` }"
                    />
                </span>
            </div>

            <div v-if="hasBadges" class="ui-app-row__badges">
                <AppBadge v-if="restarts24h > 0" variant="pending">
                    <font-awesome-icon icon="undo" aria-hidden="true" />
                    <span class="ui-app-row__mono">{{ restarts24h }}</span>
                    <span>{{ $t("Restarts (24h)") }}</span>
                </AppBadge>
                <AppBadge v-if="oom24h > 0" variant="down">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    <span class="ui-app-row__mono">{{ oom24h }}</span>
                    <span>{{ $t("OOM (24h)") }}</span>
                </AppBadge>
            </div>

            <p v-if="showReason" class="ui-app-row__reason">
                {{ app.reason }}
            </p>
        </component>

        <a
            v-if="safeUrl"
            :href="safeUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="ui-app-row__ext-link"
            :aria-label="externalLinkAriaLabel"
            :title="externalLinkAriaLabel"
        >
            <font-awesome-icon icon="external-link-alt" aria-hidden="true" />
        </a>
    </div>
</template>

<script>
import ShareLine from "./ShareLine.vue";
import Sparkline from "./Sparkline.vue";
import { formatBytes, pctBarWidth, serverTone } from "../../util-servers";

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
    name: "AppRow",
    components: { ShareLine, Sparkline },
    props: {
        app: {
            type: Object,
            required: true,
        },
        compact: {
            type: Boolean,
            default: false,
        },
        serverId: {
            type: [ Number, String ],
            default: null,
        },
        projectId: {
            type: [ Number, String ],
            default: null,
        },
        selectable: {
            type: Boolean,
            default: false,
        },
        selected: {
            type: Boolean,
            default: false,
        },
    },
    emits: [ "select" ],
    computed: {
        /**
         * Normalized status key matching StatusPill's icon set.
         * @returns {string} Known status key
         */
        normalizedStatus() {
            const raw = this.app?.status;
            return STATUS_MAP[raw] ? raw : "unknown";
        },

        /**
         * Registered Font Awesome icon name for this app's status.
         * @returns {string} Icon name
         */
        statusIcon() {
            return STATUS_MAP[this.normalizedStatus].icon;
        },

        /**
         * Translated status label text.
         * @returns {string} Localized status label
         */
        statusLabel() {
            return this.$t(STATUS_MAP[this.normalizedStatus].labelKey);
        },

        /**
         * Number of instances merged under this app (at least 1).
         * @returns {number} Instance count
         */
        instanceCount() {
            return Number.isFinite(this.app?.instanceCount) ? this.app.instanceCount : 1;
        },

        /**
         * Safe https external URL for this app, or null when missing/invalid.
         * @returns {string|null} Validated https URL
         */
        safeUrl() {
            const raw = this.app?.url;
            if (typeof raw !== "string" || !raw.trim()) {
                return null;
            }
            try {
                const parsed = new URL(raw.trim());
                return parsed.protocol === "https:" ? parsed.href : null;
            } catch {
                return null;
            }
        },

        /**
         * CPU usage formatted as cores from millicores.
         * @returns {string} Localized core count string
         */
        cpuLabel() {
            const value = this.app?.cpu;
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
         * Memory usage formatted in binary units.
         * @returns {string} Formatted bytes string
         */
        memLabel() {
            return formatBytes(this.app?.mem);
        },

        /**
         * App CPU percentage of total server capacity, or null.
         * @returns {number|null} CPU percent of server
         */
        cpuServerPct() {
            return Number.isFinite(this.app?.cpuServerPct) ? this.app.cpuServerPct : null;
        },

        /**
         * App memory percentage of total server capacity, or null.
         * @returns {number|null} Memory percent of server
         */
        memServerPct() {
            return Number.isFinite(this.app?.memServerPct) ? this.app.memServerPct : null;
        },

        /**
         * App CPU percentage of currently used resources, or null.
         * @returns {number|null} CPU percent of used
         */
        cpuUsedPct() {
            return Number.isFinite(this.app?.cpuUsedPct) ? this.app.cpuUsedPct : null;
        },

        /**
         * App memory percentage of currently used resources, or null.
         * @returns {number|null} Memory percent of used
         */
        memUsedPct() {
            return Number.isFinite(this.app?.memUsedPct) ? this.app.memUsedPct : null;
        },

        /**
         * Thin progress bar width driven by cpuUsedPct (0 to 100).
         * @returns {number} Width percentage
         */
        barWidth() {
            return pctBarWidth(this.cpuUsedPct);
        },

        /**
         * Visual tone derived from cpuUsedPct.
         * @returns {"ok"|"warn"|"down"} Tone name
         */
        shareTone() {
            return serverTone(this.cpuUsedPct);
        },

        /**
         * Guarded 24h CPU sparkline points.
         * @returns {number[]} Sparkline data points
         */
        sparkPoints() {
            return Array.isArray(this.app?.spark) ? this.app.spark : [];
        },

        /**
         * Sparkline tone mapped from status and share tone.
         * @returns {"neutral"|"warn"|"down"} Tone name
         */
        sparkTone() {
            if (this.normalizedStatus === "down") {
                return "down";
            }
            if (this.normalizedStatus === "degraded") {
                return "warn";
            }
            return this.shareTone === "ok" ? "neutral" : this.shareTone;
        },

        /**
         * Accessible sparkline label including the app name.
         * @returns {string} Localized label
         */
        sparkLabel() {
            return this.$t("serverAppCpuSparkLabel", { name: this.app?.name || "" });
        },

        /**
         * Restart count over the last 24 hours.
         * @returns {number} Restart count
         */
        restarts24h() {
            return Number.isFinite(this.app?.restarts24h) ? this.app.restarts24h : 0;
        },

        /**
         * OOM kill count over the last 24 hours.
         * @returns {number} OOM count
         */
        oom24h() {
            return Number.isFinite(this.app?.oom24h) ? this.app.oom24h : 0;
        },

        /**
         * True when at least one incident badge should render.
         * @returns {boolean} Whether to display badges
         */
        hasBadges() {
            return this.restarts24h > 0 || this.oom24h > 0;
        },

        /**
         * Show status reason in full variant when app is not up.
         * @returns {boolean} Whether to show reason text
         */
        showReason() {
            return !this.compact && this.normalizedStatus !== "up" && Boolean(this.app?.reason);
        },

        /**
         * Localized aria-label for the external-link button.
         * @returns {string} Accessible link label
         */
        externalLinkAriaLabel() {
            return this.$t("serverAppOpenLinkAria", { name: this.app?.name || "" });
        },

        /**
         * Localized aria-label for the selectable filter button.
         * @returns {string} Accessible button label
         */
        filterAriaLabel() {
            return this.$t("serverFilterByAppAria", { name: this.app?.name || "" });
        },
    },
    methods: {
        /**
         * Emit select with this app's id when the row is selectable.
         * @returns {void}
         */
        onMainClick() {
            if (this.selectable) {
                this.$emit("select", this.app.id);
            }
        },
    },
};
</script>

<style scoped>
.ui-app-row {
    display: grid;
    grid-template-columns: var(--apps-grid-columns, minmax(11rem, 15rem) minmax(7.5rem, 1fr) minmax(7.5rem, 1fr) minmax(4rem, 5.5rem) 1.75rem);
    align-items: start;
    gap: 0 var(--space-3);
    min-width: 0;
    padding: var(--space-2) var(--space-3);
    transition: background-color var(--duration-fast) var(--ease-out),
        border-color var(--duration-fast) var(--ease-out);
}

.ui-app-row--selectable:hover {
    background-color: var(--surface-hover);
}

.ui-app-row--selected {
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, var(--surface-raised));
}

.ui-app-row--selected:hover {
    background-color: color-mix(in srgb, var(--color-accent-500) 14%, var(--surface-raised));
}

.ui-app-row--compact {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: 0;
    border-radius: var(--radius-control);
}

.ui-app-row__main {
    grid-column: 1 / 5;
    grid-row: 1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    min-width: 0;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
}

.ui-app-row--selectable .ui-app-row__main {
    cursor: pointer;
}

.ui-app-row__main:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-app-row--compact .ui-app-row__main {
    display: grid;

    /* Both columns flex: an auto metrics column takes the whole card and squeezes the app name to nothing */
    grid-template-columns: minmax(6rem, 1fr) minmax(0, 1.6fr);
    gap: var(--space-1) var(--space-2);
    flex: 1 1 auto;
    padding: var(--space-1) 0;
}

.ui-app-row__identity {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.ui-app-row__status {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex: 0 0 6rem;
    width: 6rem;
    font-size: var(--text-size-caption);
    font-weight: 500;
    white-space: nowrap;
}

.ui-app-row--compact .ui-app-row__status {
    flex: 0 0 auto;
    width: auto;
}

.ui-app-row__status-icon {
    flex-shrink: 0;
    font-size: 0.75rem;
}

.ui-app-row__status--up {
    color: var(--color-up);
}

.ui-app-row__status--degraded {
    color: var(--color-pending);
}

.ui-app-row__status--down {
    color: var(--color-down);
}

.ui-app-row__status--maintenance {
    color: var(--color-maintenance);
}

.ui-app-row__status--unknown {
    color: var(--text-secondary);
}

.ui-app-row__status-text {
    color: var(--text-secondary);
    white-space: nowrap;
}

.ui-app-row__name-group {
    display: inline-flex;
    align-items: baseline;
    gap: var(--space-1);
    min-width: 0;
}

.ui-app-row__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-app-row__instances {
    flex-shrink: 0;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-app-row__metrics {
    display: contents;
}

.ui-app-row--compact .ui-app-row__metrics {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-1) var(--space-2);
    min-width: 0;
}

.ui-app-row__metric {
    display: flex;
    flex-direction: column;
    gap: 0.0625rem;
    min-width: 0;
}

.ui-app-row__metric--cpu {
    grid-column: 2;
    grid-row: 1;
}

.ui-app-row__metric--mem {
    grid-column: 3;
    grid-row: 1;
}

.ui-app-row--compact .ui-app-row__metric {
    flex-direction: row;
    align-items: baseline;
    gap: var(--space-1);
}

.ui-app-row__metric-label {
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

.ui-app-row--compact .ui-app-row__metric-label {
    position: static;
    width: auto;
    height: auto;
    margin: 0;
    overflow: visible;
    clip: auto;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-app-row--compact :deep(.ui-share-line__secondary) {
    display: none;
}

.ui-app-row--compact :deep(.ui-share-line__value) {
    font-size: var(--text-size-caption);
}

.ui-app-row__spark {
    grid-column: 4;
    grid-row: 1;
    min-width: 4rem;
}

.ui-app-row__bar-wrap {
    grid-column: 1 / -1;
}

.ui-app-row__bar-track {
    display: block;
    width: 100%;
    height: 3px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--border-subtle);
}

.ui-app-row__bar-fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    transition: width var(--duration-fast) var(--ease-out);
}

.ui-app-row__bar-fill--ok {
    background-color: var(--color-accent-500);
}

.ui-app-row__bar-fill--warn {
    background-color: var(--color-pending);
}

.ui-app-row__bar-fill--down {
    background-color: var(--color-down);
}

.ui-app-row__badges {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
}

.ui-app-row__reason {
    grid-column: 1 / -1;
    margin: 0;
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-app-row__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-app-row__ext-link {
    grid-column: 5;
    grid-row: 1;
    align-self: start;
    justify-self: end;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 1.75rem;
    height: 1.75rem;
    margin-top: 0.125rem;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    color: var(--text-tertiary);
    text-decoration: none;
    transition: color var(--duration-fast) var(--ease-out),
        background-color var(--duration-fast) var(--ease-out),
        border-color var(--duration-fast) var(--ease-out);
}

.ui-app-row--compact .ui-app-row__ext-link {
    width: 1.5rem;
    height: 1.5rem;
    margin: 0;
}

.ui-app-row__ext-link:hover {
    color: var(--color-accent-400);
    background-color: var(--surface-hover);
    border-color: var(--border-subtle);
}

.ui-app-row__ext-link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-app-row__sr-only {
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
    .ui-app-row:not(.ui-app-row--compact) {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-1) var(--space-2);
    }

    .ui-app-row--has-link:not(.ui-app-row--compact) {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__main {
        grid-column: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
    }

    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__metrics {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-2) var(--space-3);
        min-width: 0;
    }

    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__metric--cpu,
    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__metric--mem {
        grid-column: auto;
        grid-row: auto;
    }

    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__metric-label {
        position: static;
        width: auto;
        height: auto;
        margin: 0;
        overflow: visible;
        clip: auto;
        font-size: var(--text-size-caption);
        color: var(--text-tertiary);
    }

    .ui-app-row:not(.ui-app-row--compact) .ui-app-row__spark {
        grid-column: 1 / -1;
        grid-row: auto;
        min-width: 0;
    }

    .ui-app-row--has-link:not(.ui-app-row--compact) .ui-app-row__ext-link {
        grid-column: 2;
        grid-row: 1;
        margin-top: 0;
    }

    .ui-app-row--compact .ui-app-row__main {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-app-row--compact .ui-app-row__metrics {
        justify-content: flex-start;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-app-row,
    .ui-app-row__bar-fill,
    .ui-app-row__ext-link {
        transition: none;
    }
}
</style>
