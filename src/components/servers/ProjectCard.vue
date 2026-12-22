<template>
    <article class="ui-project-card">
        <header class="ui-project-card__header">
            <router-link :to="projectUrl" class="ui-project-card__name">
                <ProjectIcon
                    :url="project.iconUrl || null"
                    :name="project.name"
                    size="md"
                />
                <span class="ui-project-card__name-text">{{ project.name }}</span>
            </router-link>
            <div class="ui-project-card__header-actions">
                <StatusPill :status="project.status || 'unknown'" />
                <AppButton
                    variant="secondary"
                    size="sm"
                    icon-only
                    :to="projectUrl"
                    :aria-label="openProjectAriaLabel"
                    :title="$t('serverOpenProjectLabel')"
                    class="ui-project-card__open-btn"
                >
                    <template #icon>
                        <font-awesome-icon
                            class="ui-project-card__open-chevron"
                            icon="chevron-right"
                            aria-hidden="true"
                        />
                    </template>
                </AppButton>
            </div>
        </header>

        <p v-if="showReason" class="ui-project-card__reason">
            {{ project.reason }}
        </p>

        <div class="ui-project-card__spark">
            <Sparkline
                :points="sparkPoints"
                :height="32"
                :tone="sparkTone"
                :label="$t('CPU in the last 24 hours')"
            />
        </div>

        <div class="ui-project-card__share">
            <div class="ui-project-card__share-top">
                <span class="ui-project-card__share-label">{{ $t("% of server") }}</span>
                <span v-if="hasCpuServerPct" class="ui-project-card__mono">{{ cpuServerPctLabel }}</span>
            </div>
            <div
                class="ui-project-card__track"
                role="meter"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="hasCpuServerPct ? Math.round(barWidth) : undefined"
                :aria-valuetext="hasCpuServerPct ? undefined : $t('Unknown')"
                :aria-label="$t('% of server')"
            >
                <span
                    class="ui-project-card__fill"
                    :class="`ui-project-card__fill--${shareTone}`"
                    :style="{ width: `${barWidth}%` }"
                />
            </div>
            <span class="ui-project-card__share-sub">
                <span v-if="hasCpuUsedPct">{{ cpuUsedPctText }}</span>
            </span>
        </div>

        <dl class="ui-project-card__stats">
            <div class="ui-project-card__stat">
                <dt>{{ $t("CPU") }}</dt>
                <dd>
                    <ShareLine
                        :value="cpuLabel"
                        :server-pct="cpuServerPct"
                        :used-pct="cpuUsedPct"
                    />
                </dd>
            </div>
            <div class="ui-project-card__stat">
                <dt>{{ $t("Memory") }}</dt>
                <dd>
                    <ShareLine
                        :value="memLabel"
                        :server-pct="memServerPct"
                        :used-pct="memUsedPct"
                    />
                </dd>
            </div>
        </dl>

        <div v-if="hasEventBadges" class="ui-project-card__badges">
            <AppBadge v-if="restarts24h > 0" variant="pending">
                <font-awesome-icon icon="undo" aria-hidden="true" />
                <span class="ui-project-card__mono">{{ restarts24h }}</span>
                <span>{{ $t("Restarts (24h)") }}</span>
            </AppBadge>
            <AppBadge v-if="oom24h > 0" variant="down">
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                <span class="ui-project-card__mono">{{ oom24h }}</span>
                <span>{{ $t("OOM (24h)") }}</span>
            </AppBadge>
        </div>

        <div v-if="visibleApps.shown.length > 0" class="ui-project-card__apps">
            <AppRow
                v-for="app in visibleApps.shown"
                :key="app.id"
                :app="app"
                :server-id="serverId"
                :project-id="project.id"
                compact
            />
            <router-link
                v-if="visibleApps.more > 0"
                :to="projectUrl"
                class="ui-project-card__apps-more"
                :aria-label="moreAppsAriaLabel"
            >
                {{ $t("serverMoreCount", { count: visibleApps.more }) }}
            </router-link>
        </div>
    </article>
</template>

<script>
import AppRow from "./AppRow.vue";
import ProjectIcon from "./ProjectIcon.vue";
import ShareLine from "./ShareLine.vue";
import Sparkline from "./Sparkline.vue";
import StatusPill from "./StatusPill.vue";
import {
    appsToShow,
    formatBytes,
    formatPct,
    pctBarWidth,
    serverTone,
} from "../../util-servers";

export default {
    name: "ProjectCard",
    components: { AppRow, ProjectIcon, ShareLine, Sparkline, StatusPill },
    props: {
        project: {
            type: Object,
            required: true,
        },
        hostCpu: {
            type: Number,
            default: 0,
        },
        serverId: {
            type: [ Number, String ],
            required: true,
        },
    },
    computed: {
        /**
         * Route path to the project detail page.
         * @returns {string} Project detail URL
         */
        projectUrl() {
            return `/servers/${this.serverId}/projects/${this.project.id}`;
        },

        /**
         * True when the project is not up and has a status reason string.
         * @returns {boolean} Whether to show the reason line
         */
        showReason() {
            return this.project.status !== "up" && Boolean(this.project.reason);
        },

        /**
         * Guarded array of 24h CPU sparkline values.
         * @returns {number[]} Sparkline data points
         */
        sparkPoints() {
            return Array.isArray(this.project.spark) ? this.project.spark : [];
        },

        /**
         * Project CPU as a percentage of total server capacity, or null.
         * @returns {number|null} CPU percent of server
         */
        cpuServerPct() {
            return Number.isFinite(this.project.cpuServerPct) ? this.project.cpuServerPct : null;
        },

        /**
         * Project memory as a percentage of total server capacity, or null.
         * @returns {number|null} Memory percent of server
         */
        memServerPct() {
            return Number.isFinite(this.project.memServerPct) ? this.project.memServerPct : null;
        },

        /**
         * Project CPU as a percentage of currently used host CPU, or null.
         * @returns {number|null} CPU percent of used
         */
        cpuUsedPct() {
            return Number.isFinite(this.project.cpuUsedPct) ? this.project.cpuUsedPct : null;
        },

        /**
         * Project memory as a percentage of currently used host memory, or null.
         * @returns {number|null} Memory percent of used
         */
        memUsedPct() {
            return Number.isFinite(this.project.memUsedPct) ? this.project.memUsedPct : null;
        },

        /**
         * Formatted CPU percent of server label.
         * @returns {string} Percentage string or "-"
         */
        cpuServerPctLabel() {
            return formatPct(this.cpuServerPct);
        },

        /**
         * True when CPU percent of server can be displayed.
         * @returns {boolean} Whether to display cpuServerPct
         */
        hasCpuServerPct() {
            return this.cpuServerPctLabel !== "-";
        },

        /**
         * Formatted CPU percent of what is in use label.
         * @returns {string} Percentage string or "-"
         */
        cpuUsedPctLabel() {
            return formatPct(this.cpuUsedPct);
        },

        /**
         * True when CPU percent of what is in use can be displayed.
         * @returns {boolean} Whether to display cpuUsedPct
         */
        hasCpuUsedPct() {
            return this.cpuUsedPctLabel !== "-";
        },

        /**
         * Secondary bar caption showing share of what is in use.
         * @returns {string} Translated text
         */
        cpuUsedPctText() {
            return this.$t("serverPctOfUsed", { pct: this.cpuUsedPctLabel });
        },

        /**
         * Clamped bar width percentage from cpuServerPct (0 to 100).
         * @returns {number} Bar width percentage
         */
        barWidth() {
            return pctBarWidth(this.cpuServerPct);
        },

        /**
         * Visual tone derived from cpuServerPct.
         * @returns {"ok"|"warn"|"down"} Tone name
         */
        shareTone() {
            return serverTone(this.cpuServerPct);
        },

        /**
         * Sparkline tone mapped from the share tone.
         * @returns {"neutral"|"warn"|"down"} Sparkline tone prop
         */
        sparkTone() {
            if (this.project.status === "down") {
                return "down";
            }
            if (this.project.status === "degraded") {
                return "warn";
            }
            return this.shareTone === "ok" ? "neutral" : this.shareTone;
        },

        /**
         * Formatted CPU usage in cores from millicores.
         * @returns {string} Localized core count string
         */
        cpuLabel() {
            const value = this.project.cpu;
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
         * Formatted memory usage string.
         * @returns {string} Formatted byte value
         */
        memLabel() {
            return formatBytes(this.project.mem);
        },

        /**
         * Restart count in the last 24 hours.
         * @returns {number} Restart count
         */
        restarts24h() {
            return Number.isFinite(this.project.restarts24h) ? this.project.restarts24h : 0;
        },

        /**
         * OOM kill count in the last 24 hours.
         * @returns {number} OOM count
         */
        oom24h() {
            return Number.isFinite(this.project.oom24h) ? this.project.oom24h : 0;
        },

        /**
         * True when at least one 24h incident badge should render.
         * @returns {boolean} Whether to display the event badge row
         */
        hasEventBadges() {
            return this.restarts24h > 0 || this.oom24h > 0;
        },

        /**
         * Localized aria-label for the card footer button.
         * @returns {string} Accessible link label
         */
        openProjectAriaLabel() {
            return this.$t("serverOpenProjectAria", { name: this.project.name || "" });
        },

        /**
         * Up to 4 compact app rows plus overflow count.
         * @returns {{shown: Array<object>, more: number}} Sliced apps and overflow count
         */
        visibleApps() {
            return appsToShow(this.project.apps, 4);
        },

        /**
         * Accessible label for the "+N more" apps link.
         * @returns {string} Localized aria-label
         */
        moreAppsAriaLabel() {
            return this.$t("serverViewMoreAppsAria", {
                count: this.visibleApps.more,
                name: this.project.name || "",
            });
        },
    },
};
</script>

<style scoped>
.ui-project-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-project-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
}

.ui-project-card__header-actions {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    flex-shrink: 0;
}

.ui-project-card__open-btn {
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
}

.ui-project-card__open-chevron {
    flex-shrink: 0;
    font-size: 0.65rem;
    color: var(--text-tertiary);
    transition: color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-out);
}

.ui-project-card__open-btn:hover .ui-project-card__open-chevron,
.ui-project-card__open-btn:focus-visible .ui-project-card__open-chevron {
    color: var(--color-accent-400);
    transform: translateX(1px);
}

.ui-project-card__name {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    line-height: 1.3;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-project-card__name-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-project-card__name:hover {
    color: var(--color-accent-400);
}

.ui-project-card__name:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-project-card__reason {
    margin: 0;
    font-size: var(--text-size-caption);
    line-height: 1.4;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-project-card__spark {
    padding-top: var(--space-1);
}

.ui-project-card__share {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-project-card__share-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: 1.35em;
    font-size: var(--text-size-caption);
    line-height: 1.35;
}

.ui-project-card__share-label {
    color: var(--text-secondary);
}

.ui-project-card__share-sub {
    min-height: 1.35em;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    line-height: 1.35;
    color: var(--text-tertiary);
}

.ui-project-card__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-project-card__track {
    width: 100%;
    height: 4px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--border-subtle);
}

.ui-project-card__fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    transition: width var(--duration-fast) var(--ease-out);
}

.ui-project-card__fill--ok {
    background-color: var(--color-accent-500);
}

.ui-project-card__fill--warn {
    background-color: var(--color-pending);
}

.ui-project-card__fill--down {
    background-color: var(--color-down);
}

.ui-project-card__stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin: 0;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-project-card__stat {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.ui-project-card__stat dt {
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--text-tertiary);
}

.ui-project-card__stat dd {
    margin: 0;
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-primary);
}

.ui-project-card__badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-project-card__apps {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-project-card__apps-more {
    align-self: flex-start;
    padding-top: 0.125rem;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-caption);
    font-weight: 500;
    color: var(--color-accent-400);
    text-decoration: none;
}

.ui-project-card__apps-more:hover {
    text-decoration: underline;
}

.ui-project-card__apps-more:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

@media (prefers-reduced-motion: reduce) {
    .ui-project-card__fill,
    .ui-project-card__open-chevron {
        transition: none;
    }

    .ui-project-card__open-btn:hover .ui-project-card__open-chevron,
    .ui-project-card__open-btn:focus-visible .ui-project-card__open-chevron {
        transform: none;
    }
}
</style>
