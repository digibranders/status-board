<template>
    <div class="ui-about">
        <header class="ui-about__hero">
            <img class="ui-about__icon" width="56" height="56" src="/icon.svg" alt="" />
            <div class="ui-about__intro">
                <h2 class="ui-about__name">
                    {{ $t("Statusboard") }}
                    <span v-if="version" class="ui-about__version">{{ version }}</span>
                </h2>
                <p class="ui-about__tagline">{{ $t("aboutTagline") }}</p>
            </div>

            <!-- Statusboard's own pulse: decoration only, the facts are in the text below it -->
            <svg class="ui-about__pulse" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true">
                <path class="ui-about__pulse-base" :d="pulsePath" />
                <path class="ui-about__pulse-beat" :d="pulsePath" pathLength="100" />
            </svg>

            <p v-if="$root.isFrontendBackendVersionMatched" class="ui-about__state">
                <StatusDot state="up" />
                <span>{{ $t("aboutInStep") }}</span>
            </p>
            <p v-else class="ui-about__state ui-about__state--warn" role="alert">
                <font-awesome-icon icon="exclamation-triangle" aria-hidden="true" />
                <span>{{ $t("Frontend Version do not match backend version!") }}</span>
            </p>
        </header>

        <div class="ui-about__tiles">
            <StatTile :label="$t('aboutRunningFor')" :value="runningFor" :hint="since" />
            <StatTile :label="$t('aboutMonitors')" :value="monitorCount" />
            <StatTile :label="$t('Status Pages')" :value="statusPageCount" />
        </div>

        <section class="ui-about__section" aria-labelledby="about-install">
            <h3 id="about-install" class="ui-about__heading">{{ $t("aboutThisInstall") }}</h3>
            <dl class="ui-about__facts">
                <div v-for="fact in facts" :key="fact.label" class="ui-about__fact">
                    <dt>{{ fact.label }}</dt>
                    <dd>{{ fact.value }}</dd>
                </div>
            </dl>
        </section>

        <footer class="ui-about__footer">
            <span>
                {{ $t("aboutSupport") }}:
                <a :href="`mailto:${supportEmail}`">{{ supportEmail }}</a>
            </span>
            <span>{{ $t("aboutMadeBy") }}</span>
        </footer>
    </div>
</template>

<script>
import { formatDuration } from "../../util-servers";

const SUPPORT_EMAIL = "developer@fynix.digital";
const UNKNOWN = "-";
const DATABASE_NAMES = {
    sqlite: "SQLite",
    mariadb: "MariaDB",
    "embedded-mariadb": "MariaDB",
};
/** One flat stretch and one beat, three times over, drawn like the logo's line */
const PULSE_PATH = "M0 30 " + [ 0, 200, 400 ].map((x) => `H${x + 110} l10 -18 l12 36 l10 -28 l8 10 H${x + 200}`).join(" ");

export default {
    data() {
        return {
            nowSec: Math.floor(Date.now() / 1000),
            timer: null,
        };
    },
    computed: {
        supportEmail() {
            return SUPPORT_EMAIL;
        },

        pulsePath() {
            return PULSE_PATH;
        },

        /**
         * The server version, empty until the server has sent it.
         * @returns {string} Version string
         */
        version() {
            return this.$root.info.version || "";
        },

        /**
         * How long the server process has been up, such as "2d 4h".
         * @returns {string} Duration, or a dash while unknown
         */
        runningFor() {
            const startedAt = this.$root.info.startedAt;
            if (!Number.isFinite(startedAt)) {
                return UNKNOWN;
            }
            return formatDuration(Math.max(0, this.nowSec - startedAt));
        },

        /**
         * The moment the server process started, as the hint under the duration.
         * @returns {string} "Since <date and time>", or empty while unknown
         */
        since() {
            const startedAt = this.$root.info.startedAt;
            if (!Number.isFinite(startedAt)) {
                return "";
            }
            return this.$t("aboutSince", { time: this.$root.unixToDateTime(startedAt) });
        },

        /**
         * Monitors this person can see. A dash until the list has loaded, so an unknown never reads as zero.
         * @returns {number|string} Count or dash
         */
        monitorCount() {
            return this.$root.monitorListLoaded ? Object.keys(this.$root.monitorList).length : UNKNOWN;
        },

        /**
         * Status pages this person can see, or a dash until the list has loaded.
         * @returns {number|string} Count or dash
         */
        statusPageCount() {
            return this.$root.statusPageListLoaded ? Object.keys(this.$root.statusPageList).length : UNKNOWN;
        },

        /**
         * What this install is made of. A value the server has not sent shows as a dash.
         * @returns {Array<{label: string, value: string}>} Rows of the facts list
         */
        facts() {
            const info = this.$root.info;
            const runtime = info.runtime ? `${info.runtime.platform} ${info.runtime.arch}` : UNKNOWN;
            let container = UNKNOWN;
            if (typeof info.isContainer === "boolean") {
                container = info.isContainer ? this.$t("Yes") : this.$t("No");
            }
            return [
                { label: this.$t("aboutServerVersion"), value: this.version || UNKNOWN },
                { label: this.$t("aboutWebVersion"), value: this.$root.frontendVersion },
                { label: this.$t("aboutDatabase"), value: DATABASE_NAMES[info.dbType] ?? info.dbType ?? UNKNOWN },
                { label: this.$t("aboutRunsOn"), value: runtime },
                { label: this.$t("aboutContainer"), value: container },
                { label: this.$t("Server Timezone"), value: info.serverTimezone || UNKNOWN },
            ];
        },
    },
    mounted() {
        this.timer = setInterval(() => {
            this.nowSec = Math.floor(Date.now() / 1000);
        }, 30000);
    },
    beforeUnmount() {
        clearInterval(this.timer);
    },
};
</script>

<style scoped>
.ui-about {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    max-width: 56rem;
}

.ui-about__hero {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3) var(--space-4);
}

.ui-about__icon {
    border-radius: var(--radius-panel);
}

.ui-about__name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-size-page);
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text-primary);
}

.ui-about__version {
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    letter-spacing: 0;
    color: var(--text-secondary);
}

.ui-about__tagline {
    margin: var(--space-1) 0 0;
    color: var(--text-secondary);
}

.ui-about__pulse {
    grid-column: 1 / -1;
    width: 100%;
    height: 3.5rem;
    overflow: visible;
}

.ui-about__pulse path {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
}

.ui-about__pulse-base {
    stroke: var(--border-default);
}

/* A short lit stretch that travels along the line, left to right */
.ui-about__pulse-beat {
    stroke: var(--color-accent-400);
    stroke-dasharray: 12 88;
    stroke-dashoffset: 100;
    animation: ui-about-beat 4s linear infinite;
}

@keyframes ui-about-beat {
    to {
        stroke-dashoffset: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-about__pulse-beat {
        animation: none;
        stroke-dasharray: none;
    }
}

.ui-about__state {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    color: var(--text-secondary);
}

.ui-about__state--warn {
    color: var(--color-pending);
}

.ui-about__tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
}

.ui-about__heading {
    margin: 0 0 var(--space-2);
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-about__facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: var(--space-6);
    margin: 0;
}

.ui-about__fact {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--border-subtle);
}

.ui-about__fact dt {
    font-weight: 400;
    color: var(--text-secondary);
}

.ui-about__fact dd {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    text-align: right;
    overflow-wrap: anywhere;
    color: var(--text-primary);
}

.ui-about__footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-about__footer a {
    color: var(--color-accent-400);
}

@media (max-width: 640px) {
    .ui-about__tiles,
    .ui-about__facts {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
