<template>
    <article class="ui-server-card">
        <header class="ui-server-card__header">
            <div class="ui-server-card__heading">
                <router-link :to="serverUrl" class="ui-server-card__name">
                    {{ server.name }}
                </router-link>
                <span v-if="server.lastSeen" class="ui-server-card__seen" :title="fullLastSeen">
                    <font-awesome-icon icon="clock" aria-hidden="true" />
                    {{ $t("serverLastSeen", { time: ago(server.lastSeen) }) }}
                </span>
            </div>
            <StatusPill :status="server.status || 'unknown'" />
        </header>

        <div v-if="hasReport" class="ui-server-card__metrics">
            <div v-for="bar in bars" :key="bar.key" class="ui-server-card__meter-row">
                <div class="ui-server-card__meter-top">
                    <span class="ui-server-card__meter-label">
                        {{ bar.label }}
                        <span
                            v-if="bar.tone === 'warn'"
                            class="ui-server-card__flag ui-server-card__flag--warn"
                        >
                            <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                            {{ $t("High") }}
                        </span>
                        <span
                            v-else-if="bar.tone === 'down'"
                            class="ui-server-card__flag ui-server-card__flag--down"
                        >
                            <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                            {{ $t("Critical") }}
                        </span>
                    </span>
                    <span class="ui-server-card__meter-value">{{ bar.displayValue }}</span>
                </div>
                <div
                    class="ui-server-card__track"
                    role="meter"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-valuenow="bar.valueNow"
                    :aria-label="bar.label"
                >
                    <span
                        class="ui-server-card__fill"
                        :class="`ui-server-card__fill--${bar.tone}`"
                        :style="{ width: `${bar.width}%` }"
                    />
                </div>
            </div>
        </div>
        <div v-else class="ui-server-card__waiting">
            <font-awesome-icon icon="clock" aria-hidden="true" />
            <span>{{ $t("Waiting for the first report") }}</span>
        </div>

        <div v-if="hasSparkline" class="ui-server-card__spark">
            <Sparkline
                :points="server.cpuSpark"
                :height="32"
                :tone="sparkTone"
                :label="$t('CPU in the last 24 hours')"
            />
        </div>

        <div v-if="projects.length > 0" class="ui-server-card__chips">
            <router-link
                v-for="project in visibleProjects"
                :key="project.id"
                :to="`/servers/${server.id}/projects/${project.id}`"
                class="ui-server-card__chip"
                :class="`ui-server-card__chip--${projectStatusKey(project.status)}`"
                :title="projectChipTitle(project)"
                :aria-label="projectChipTitle(project)"
            >
                <font-awesome-icon
                    class="ui-server-card__chip-icon"
                    :icon="projectStatusIcon(project.status)"
                    aria-hidden="true"
                />
                <span class="ui-server-card__chip-name">{{ project.name }}</span>
                <font-awesome-icon
                    class="ui-server-card__chip-chevron"
                    icon="chevron-right"
                    aria-hidden="true"
                />
            </router-link>
            <router-link
                v-if="overflowCount > 0"
                :to="serverUrl"
                class="ui-server-card__chip ui-server-card__chip--more"
            >
                <span>{{ $t("serverMoreCount", { count: overflowCount }) }}</span>
                <font-awesome-icon
                    class="ui-server-card__chip-chevron"
                    icon="chevron-right"
                    aria-hidden="true"
                />
            </router-link>
        </div>

        <footer class="ui-server-card__footer">
            <AppButton
                variant="ghost"
                size="sm"
                :to="footerUrl"
                :aria-label="footerAriaLabel"
                class="ui-server-card__footer-link"
            >
                <span>{{ footerLabel }}</span>
                <font-awesome-icon
                    class="ui-server-card__footer-chevron"
                    icon="chevron-right"
                    aria-hidden="true"
                />
            </AppButton>
        </footer>
    </article>
</template>

<script>
import Sparkline from "./Sparkline.vue";
import StatusPill from "./StatusPill.vue";
import servers from "../../mixins/servers";
import { formatPercent, serverTone } from "../../util-servers";

const MAX_PROJECT_CHIPS = 4;

const PROJECT_STATUS = {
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
    maintenance: {
        icon: "wrench",
        labelKey: "Maintenance",
    },
    unknown: {
        icon: "question-circle",
        labelKey: "Unknown",
    },
};

export default {
    name: "ServerCard",
    components: { Sparkline, StatusPill },
    mixins: [ servers ],
    props: {
        server: {
            type: Object,
            required: true,
        },
    },
    computed: {
        /**
         * Route path to the server detail page.
         * @returns {string} Server detail URL
         */
        serverUrl() {
            return `/servers/${this.server.id}`;
        },

        /**
         * True when at least one host metric percentage has been reported.
         * @returns {boolean} Whether the server has reported metrics
         */
        hasReport() {
            return (
                Number.isFinite(this.server.cpuPercent) ||
                Number.isFinite(this.server.memPercent) ||
                Number.isFinite(this.server.diskPercent)
            );
        },

        /**
         * True when the server carries 24h CPU sparkline values.
         * @returns {boolean} Whether to render the sparkline
         */
        hasSparkline() {
            return this.hasReport && Array.isArray(this.server.cpuSpark) && this.server.cpuSpark.length > 0;
        },

        /**
         * Full formatted timestamp for the last-seen tooltip.
         * Numeric values are treated as Unix seconds.
         * @returns {string} Full timestamp string
         */
        fullLastSeen() {
            const value = this.server.lastSeen;
            if (!value) {
                return "";
            }
            if (typeof value === "number") {
                return this.$root.unixToDateTime(value);
            }
            return this.$root.datetime(value);
        },

        /**
         * Sparkline tone mapped from the server CPU tone.
         * @returns {"neutral"|"warn"|"down"} Sparkline tone prop
         */
        sparkTone() {
            const tone = serverTone(this.server.cpuPercent);
            return tone === "ok" ? "neutral" : tone;
        },

        /**
         * Meter definitions for CPU, Memory and Disk.
         * @returns {Array<object>} Bar metadata list
         */
        bars() {
            return [
                this.buildBar("cpu", this.$t("CPU"), this.server.cpuPercent),
                this.buildBar("mem", this.$t("Memory"), this.server.memPercent),
                this.buildBar("disk", this.$t("Disk"), this.server.diskPercent),
            ];
        },

        /**
         * Projects list guarded to an array.
         * @returns {Array<object>} Projects on this server
         */
        projects() {
            return Array.isArray(this.server.projects) ? this.server.projects : [];
        },

        /**
         * Up to 4 project chips shown directly on the card.
         * @returns {Array<object>} Visible project chips
         */
        visibleProjects() {
            return this.projects.slice(0, MAX_PROJECT_CHIPS);
        },

        /**
         * Number of projects hidden beyond the chip cap.
         * @returns {number} Overflow project count
         */
        overflowCount() {
            return Math.max(0, this.projects.length - MAX_PROJECT_CHIPS);
        },

        /**
         * Target URL for the footer link.
         * @returns {string} Projects tab URL when projects exist, otherwise server detail URL
         */
        footerUrl() {
            return this.projects.length > 0
                ? `${this.serverUrl}?tab=projects`
                : this.serverUrl;
        },

        /**
         * Visible label for the footer link.
         * @returns {string} Localized footer action text
         */
        footerLabel() {
            if (this.projects.length > 0) {
                return this.$t("serverViewProjectsCount", { count: this.projects.length });
            }
            return this.$t("Open server");
        },

        /**
         * Accessible label for the footer link including the server name.
         * @returns {string} Localized aria-label string
         */
        footerAriaLabel() {
            if (this.projects.length > 0) {
                return this.$t("serverViewProjectsAria", {
                    name: this.server.name,
                    count: this.projects.length,
                });
            }
            return this.$t("serverOpenServerAria", {
                name: this.server.name,
            });
        },
    },
    methods: {
        /**
         * Build normalized meter data for one metric bar.
         * @param {string} key Stable metric key
         * @param {string} label Translated label
         * @param {number|null|undefined} rawValue Usage percentage
         * @returns {object} Normalized meter description
         */
        buildBar(key, label, rawValue) {
            if (!Number.isFinite(rawValue)) {
                return {
                    key,
                    label,
                    tone: "ok",
                    width: 0,
                    valueNow: 0,
                    displayValue: "-",
                };
            }
            const clamped = Math.max(0, Math.min(100, rawValue));
            return {
                key,
                label,
                tone: serverTone(rawValue),
                width: clamped,
                valueNow: Math.round(clamped),
                displayValue: formatPercent(clamped),
            };
        },

        /**
         * Normalize a project status string to a known key.
         * @param {string} status Raw project status
         * @returns {string} Known status key
         */
        projectStatusKey(status) {
            return PROJECT_STATUS[status] ? status : "unknown";
        },

        /**
         * Font Awesome icon name matching a project's status.
         * @param {string} status Raw project status
         * @returns {string} Registered icon name
         */
        projectStatusIcon(status) {
            return PROJECT_STATUS[this.projectStatusKey(status)].icon;
        },

        /**
         * Accessible label and title to open a project, including its status.
         * @param {object} project Project chip data
         * @returns {string} Translated chip description
         */
        projectChipTitle(project) {
            const key = this.projectStatusKey(project.status);
            return this.$t("serverOpenProject", {
                name: project.name,
                status: this.$t(PROJECT_STATUS[key].labelKey),
            });
        },
    },
};
</script>

<style scoped>
.ui-server-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-4);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-server-card__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-server-card__heading {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
}

.ui-server-card__name {
    overflow: hidden;
    font-size: var(--text-size-section);
    font-weight: 600;
    line-height: 1.3;
    color: var(--text-primary);
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-server-card__name:hover {
    color: var(--color-accent-400);
}

.ui-server-card__name:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-radius: var(--radius-control);
}

.ui-server-card__chip:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
    border-color: var(--color-accent-500);
}

.ui-server-card__seen {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-server-card__metrics {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
}

.ui-server-card__meter-row {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
}

.ui-server-card__meter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: var(--text-size-caption);
}

.ui-server-card__meter-label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-secondary);
}

.ui-server-card__flag {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: var(--text-size-caption);
    font-weight: 600;
}

.ui-server-card__flag--warn {
    color: var(--color-pending);
}

.ui-server-card__flag--down {
    color: var(--color-down);
}

.ui-server-card__meter-value {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: var(--text-primary);
}

.ui-server-card__track {
    width: 100%;
    height: 0.375rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background-color: var(--surface-hover);
}

.ui-server-card__fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    transition: width var(--duration-fast) var(--ease-out);
}

.ui-server-card__fill--ok {
    background-color: var(--color-accent-500);
}

.ui-server-card__fill--warn {
    background-color: var(--color-pending);
}

.ui-server-card__fill--down {
    background-color: var(--color-down);
}

.ui-server-card__waiting {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px dashed var(--border-default);
    border-radius: var(--radius-control);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-server-card__spark {
    padding-top: var(--space-1);
}

.ui-server-card__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-server-card__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    max-width: 100%;
    padding: 0.1875rem 0.5rem;
    border: 1px solid var(--border-default);
    border-radius: var(--radius-pill);
    background-color: var(--surface-base);
    font-size: var(--text-size-caption);
    color: var(--text-primary);
    text-decoration: none;
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-out), border-color var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out);
}

.ui-server-card__chip:hover {
    background-color: color-mix(in srgb, var(--color-accent-500) 10%, var(--surface-hover));
    border-color: var(--color-accent-500);
    color: var(--text-primary);
}

.ui-server-card__chip-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-server-card__chip-icon {
    flex-shrink: 0;
    font-size: 0.7rem;
    color: var(--text-secondary);
}

.ui-server-card__chip-chevron {
    flex-shrink: 0;
    font-size: 0.625rem;
    color: var(--text-tertiary);
    transition: color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-out);
}

.ui-server-card__chip:hover .ui-server-card__chip-chevron,
.ui-server-card__chip:focus-visible .ui-server-card__chip-chevron {
    color: var(--color-accent-400);
    transform: translateX(1px);
}

.ui-server-card__chip--up .ui-server-card__chip-icon {
    color: var(--color-up);
}

.ui-server-card__chip--degraded .ui-server-card__chip-icon {
    color: var(--color-pending);
}

.ui-server-card__chip--down .ui-server-card__chip-icon {
    color: var(--color-down);
}

.ui-server-card__chip--maintenance .ui-server-card__chip-icon {
    color: var(--color-maintenance);
}

.ui-server-card__chip--more {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}

.ui-server-card__chip--more:hover {
    color: var(--text-primary);
}

.ui-server-card__footer {
    display: flex;
    align-items: center;
    margin-top: auto;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
}

.ui-server-card__footer-link {
    width: 100%;
    justify-content: space-between;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}

.ui-server-card__footer-link:hover,
.ui-server-card__footer-link:focus-visible {
    color: var(--text-primary);
}

.ui-server-card__footer-link :deep(.ui-btn__label) {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    width: 100%;
}

.ui-server-card__footer-chevron {
    flex-shrink: 0;
    font-size: 0.7rem;
    color: var(--text-tertiary);
    transition: color var(--duration-fast) var(--ease-out), transform var(--duration-fast) var(--ease-out);
}

.ui-server-card__footer-link:hover .ui-server-card__footer-chevron,
.ui-server-card__footer-link:focus-visible .ui-server-card__footer-chevron {
    color: var(--color-accent-400);
    transform: translateX(2px);
}

@media (prefers-reduced-motion: reduce) {
    .ui-server-card__fill,
    .ui-server-card__chip,
    .ui-server-card__chip-chevron,
    .ui-server-card__footer-chevron {
        transition: none;
    }

    .ui-server-card__chip:hover .ui-server-card__chip-chevron,
    .ui-server-card__chip:focus-visible .ui-server-card__chip-chevron,
    .ui-server-card__footer-link:hover .ui-server-card__footer-chevron,
    .ui-server-card__footer-link:focus-visible .ui-server-card__footer-chevron {
        transform: none;
    }
}
</style>
