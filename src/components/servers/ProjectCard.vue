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
                <span class="ui-project-card__share-label">{{ $t("Share of host") }}</span>
                <span class="ui-project-card__mono">{{ shareLabel }}</span>
            </div>
            <div
                class="ui-project-card__track"
                role="meter"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="Math.round(share)"
                :aria-label="$t('Share of host')"
            >
                <span
                    class="ui-project-card__fill"
                    :class="`ui-project-card__fill--${shareTone}`"
                    :style="{ width: `${share}%` }"
                />
            </div>
        </div>

        <dl class="ui-project-card__stats">
            <div class="ui-project-card__stat">
                <dt>{{ $t("CPU") }}</dt>
                <dd class="ui-project-card__mono">{{ cpuLabel }}</dd>
            </div>
            <div class="ui-project-card__stat">
                <dt>{{ $t("Memory") }}</dt>
                <dd class="ui-project-card__mono">{{ memLabel }}</dd>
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
    </article>
</template>

<script>
import ProjectIcon from "./ProjectIcon.vue";
import Sparkline from "./Sparkline.vue";
import StatusPill from "./StatusPill.vue";
import {
    formatBytes,
    formatPercent,
    serverTone,
    shareOfHost,
} from "../../util-servers";

export default {
    name: "ProjectCard",
    components: { ProjectIcon, Sparkline, StatusPill },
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
         * Percentage share of host CPU capped at 100.
         * @returns {number} Share percentage (0 to 100)
         */
        share() {
            return shareOfHost(this.project.cpu, this.hostCpu);
        },

        /**
         * Formatted mono share percentage string.
         * @returns {string} Percentage label
         */
        shareLabel() {
            return formatPercent(this.share);
        },

        /**
         * Visual tone derived from share percentage.
         * @returns {"ok"|"warn"|"down"} Tone name
         */
        shareTone() {
            return serverTone(this.share);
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
    font-size: var(--text-size-caption);
}

.ui-project-card__share-label {
    color: var(--text-secondary);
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
