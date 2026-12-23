<template>
    <section class="ui-steps" :aria-labelledby="headingId">
        <div class="ui-steps__head">
            <h2 :id="headingId" class="ui-steps__title">{{ $t("Steps") }}</h2>
            <div v-if="canOpen" class="ui-steps__search">
                <AppInput
                    :model-value="query"
                    :placeholder="$t('Search logs')"
                    :aria-label="$t('Search logs')"
                    type="search"
                    autocomplete="off"
                    @update:model-value="onSearch"
                />
            </div>
        </div>

        <p v-if="note" class="ui-steps__note">
            {{ $t(note.text) }}
            <router-link v-if="note.to" :to="note.to">{{ $t(note.link) }}</router-link>
        </p>
        <p v-if="searching" class="ui-steps__note" role="status">
            {{ matchCount === 0 ? $t("No lines match") : $t(matchKey, { count: matchCount }) }}<template v-if="searchedPart">.
                {{ $t("Only the end of the longest steps was searched.") }}
                <a v-if="githubUrl" :href="githubUrl" target="_blank" rel="noopener noreferrer">{{ $t("Full log on GitHub") }}</a>
            </template>
        </p>
        <div v-if="error" class="ui-steps__error" role="alert">
            <span>
                <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                {{ error }}
            </span>
            <AppButton size="sm" variant="secondary" :loading="loading" @click="loadLog">{{ $t("Try again") }}</AppButton>
        </div>

        <ol class="ui-steps__list">
            <li v-for="step in shown" :key="step.number ?? step.name" class="ui-steps__step">
                <component
                    :is="opens(step) ? 'button' : 'div'"
                    :type="opens(step) ? 'button' : null"
                    class="ui-steps__row"
                    :class="{ 'ui-steps__row--button': opens(step) }"
                    :aria-expanded="opens(step) ? String(isOpen(step)) : null"
                    :aria-controls="opens(step) ? `${headingId}-${step.number}` : null"
                    @click="opens(step) && toggle(step)"
                >
                    <font-awesome-icon
                        v-if="canOpen"
                        icon="chevron-right"
                        class="ui-steps__chevron"
                        :class="{ 'ui-steps__chevron--open': isOpen(step), 'ui-steps__chevron--none': !opens(step) }"
                        aria-hidden="true"
                    />
                    <span class="ui-steps__state" :class="`ui-steps__state--${stateOf(step).tone}`">
                        <font-awesome-icon :icon="stateOf(step).icon" :class="{ 'ui-steps__spin': step.status === 'in_progress' }" aria-hidden="true" />
                        <span class="ui-steps__sr-only">{{ $t(stateOf(step).label) }}</span>
                    </span>
                    <span class="ui-steps__name">{{ step.name }}</span>
                    <span v-if="searching" class="ui-steps__usual">{{ found.get(step.number)?.count }}</span>
                    <span v-else-if="step.slow" class="ui-steps__usual ui-steps__usual--slow">
                        {{ $t("Slow, usual {time}", { time: seconds(step.usualSeconds) }) }}
                    </span>
                    <span v-else-if="Number.isFinite(step.usualSeconds)" class="ui-steps__usual">
                        {{ $t("usual {time}", { time: seconds(step.usualSeconds) }) }}
                    </span>
                    <span class="ui-steps__time">{{ timeOf(step) }}</span>
                </component>

                <div v-if="isOpen(step)" :id="`${headingId}-${step.number}`" class="ui-steps__body">
                    <Skeleton v-if="loading" height="4rem" />
                    <template v-else-if="linesOf(step)">
                        <p v-if="leftOut(step)" class="ui-steps__cut">
                            {{ $t(leftOut(step).text, leftOut(step).values) }}
                            <a v-if="githubUrl" :href="`${githubUrl}#step:${step.number}:1`" target="_blank" rel="noopener noreferrer">
                                {{ $t("Full log on GitHub") }}
                            </a>
                        </p>
                        <ol :ref="(el) => keepBox(step, el)" class="ui-steps__log" tabindex="0" :aria-label="$t('Log of {step}', { step: step.name })">
                            <li v-for="line in linesOf(step)" :key="line.n" class="ui-steps__line" :class="line.kind ? `ui-steps__line--${line.kind}` : null">
                                <span class="ui-steps__n" aria-hidden="true">{{ line.n }}</span>
                                <span class="ui-steps__text"><b v-if="LEVELS[line.kind]">{{ $t(LEVELS[line.kind]) }}: </b><template v-if="searching"><template v-for="(piece, i) in pieces(line.text)" :key="i"><mark v-if="piece.hit">{{ piece.text }}</mark><template v-else>{{ piece.text }}</template></template></template><template v-else>{{ line.text }}</template></span>
                            </li>
                        </ol>
                    </template>
                    <p v-else-if="!error" class="ui-steps__cut">{{ $t("This step wrote nothing.") }}</p>
                </div>
            </li>
        </ol>
    </section>
</template>

<script>
import { useId } from "vue";
import { debounce, markMatches, pluralKey, runDuration, searchLog, stepState } from "../../util-runners";
import servers from "../../mixins/servers";

const SEARCH_WAIT_MS = 200;

export default {
    name: "RunSteps",
    mixins: [ servers ],
    props: {
        /** Database id of the job */
        runId: {
            type: Number,
            required: true,
        },
        serverId: {
            type: Number,
            required: true,
        },
        /** Steps of mergeSteps */
        steps: {
            type: Array,
            required: true,
        },
        /** True or false once GitHub was asked, null before that */
        connected: {
            type: Boolean,
            default: null,
        },
        /** Whether the job ended, by GitHub's word when it is known */
        ended: {
            type: Boolean,
            required: true,
        },
        /** Address of the job on GitHub, or an empty string */
        githubUrl: {
            type: String,
            default: "",
        },
    },
    setup() {
        return { headingId: useId() };
    },
    data() {
        return {
            LEVELS: { error: "Error", warning: "Warning", notice: "Notice" },
            log: null,
            loading: false,
            error: "",
            query: "",
            // The search that the list shows, a moment after typing
            applied: "",
            opened: [],
            closedInSearch: [],
        };
    },
    computed: {
        /**
         * @returns {boolean} Whether the person may read logs. The server refuses everyone else.
         */
        admin() {
            return this.$root.canOpen("/runners/new");
        },

        /**
         * @returns {boolean} True when steps can open to show their log
         */
        canOpen() {
            return this.admin && this.connected === true && this.ended;
        },

        /**
         * Why there is no log to open, or no step to see yet.
         * @returns {?{text: string, to?: string, link?: string}} en.json keys, or null when logs can open or nothing is known yet
         */
        note() {
            if (this.connected === false && this.admin) {
                return {
                    text: this.ended ? "Logs need a read-only GitHub token." : "Live steps and logs need a read-only GitHub token.",
                    to: `/runners/machines/${this.serverId}`,
                    link: "Add it to the machine",
                };
            }
            if (this.connected === false && !this.ended) {
                return { text: "Steps show up when the job ends." };
            }
            if (this.connected && !this.ended) {
                return { text: this.admin ? "Steps update while the job runs. Logs open when it ends." : "Steps update while the job runs." };
            }
            return null;
        },

        /**
         * @returns {boolean} True while the list shows search results
         */
        searching() {
            return this.applied.trim() !== "" && this.log !== null;
        },

        /**
         * @returns {Map<number, object>} Log of each step that wrote something
         */
        logByStep() {
            return new Map((this.log ?? []).map((step) => [ step.number, step ]));
        },

        /**
         * @returns {Map<number, {count: number, lines: object[]}>} Matching lines by step
         */
        found() {
            return this.searching ? searchLog(this.log, this.applied) : new Map();
        },

        /**
         * @returns {number} Matching lines in the whole job
         */
        matchCount() {
            return [ ...this.found.values() ].reduce((sum, { count }) => sum + count, 0);
        },

        /**
         * @returns {boolean} True when a step wrote more lines than the server sends, so a search misses the first ones
         */
        searchedPart() {
            return this.log.some((step) => step.total > step.lines.length);
        },

        /**
         * @returns {string} en.json key for the number of matches
         */
        matchKey() {
            return pluralKey(this.matchCount, "1 matching line", "{count} matching lines");
        },

        /**
         * @returns {object[]} All steps, or the ones with a match
         */
        shown() {
            return this.searching ? this.steps.filter((step) => this.found.has(step.number)) : this.steps;
        },

        /**
         * @returns {?object} The step that failed
         */
        failed() {
            return this.steps.find((step) => step.conclusion === "failure") ?? null;
        },
    },
    watch: {
        canOpen: {
            immediate: true,
            handler(can) {
                // The failed step is what people come for, so it opens by itself
                if (can && this.failed && !this.opened.includes(this.failed.number)) {
                    this.toggle(this.failed);
                }
            },
        },
    },
    created() {
        this.applySearch = debounce(() => {
            this.applied = this.query;
            this.closedInSearch = [];
        }, SEARCH_WAIT_MS);
    },
    beforeUnmount() {
        this.applySearch.cancel();
    },
    methods: {
        seconds: runDuration,
        stateOf: stepState,

        /**
         * @param {object} step Step
         * @returns {string} How long it took, or its state when it has no length
         */
        timeOf(step) {
            const waiting = step.status !== "completed" && step.status !== "in_progress";
            return step.conclusion === "skipped" || waiting ? this.$t(stepState(step).label) : runDuration(step.seconds);
        },

        /**
         * @param {object} step Step
         * @returns {boolean} True when the row is a button
         */
        opens(step) {
            return this.canOpen && step.conclusion !== "skipped";
        },

        /**
         * @param {object} step Step
         * @returns {boolean} True when its log shows
         */
        isOpen(step) {
            if (!this.opens(step)) {
                return false;
            }
            return this.searching ? !this.closedInSearch.includes(step.number) : this.opened.includes(step.number);
        },

        /**
         * Open or close a step. The first one that opens loads the log of the whole job.
         * @param {object} step Step
         * @returns {void}
         */
        toggle(step) {
            const key = this.searching ? "closedInSearch" : "opened";
            this[key] = this[key].includes(step.number) ? this[key].filter((n) => n !== step.number) : [ ...this[key], step.number ];
            this.loadLog();
        },

        /**
         * Load the log once.
         * @returns {void}
         */
        loadLog() {
            if (this.log || this.loading) {
                return;
            }
            this.loading = true;
            this.error = "";
            // The page shows the error itself, so no toast
            this.callServersQuiet("getCiJobLog", this.runId)
                .then((reply) => {
                    // Thousands of lines that never change need no tracking
                    this.log = Object.freeze(reply.steps);
                })
                .catch((err) => {
                    this.error = err?.message || this.$t("Failed to load the log");
                })
                .finally(() => {
                    this.loading = false;
                });
        },

        /**
         * @param {string} value Text in the search box
         * @returns {void}
         */
        onSearch(value) {
            this.query = value;
            this.applySearch();
            this.loadLog();
        },

        /**
         * @param {object} step Step
         * @returns {?object[]} Lines to show, null when the step wrote nothing
         */
        linesOf(step) {
            return (this.searching ? this.found : this.logByStep).get(step.number)?.lines ?? null;
        },

        /**
         * @param {object} step Step
         * @returns {?{text: string, values: object}} What to say when some lines are not shown
         */
        leftOut(step) {
            const kept = this.linesOf(step).length;
            const total = this.searching ? this.found.get(step.number).count : this.logByStep.get(step.number).total;
            if (kept >= total) {
                return null;
            }
            return { text: this.searching ? "Showing the first {kept} of {total} matches." : "Showing the last {kept} of {total} lines.", values: { kept, total } };
        },

        /**
         * @param {string} text Line
         * @returns {Array<{text: string, hit: boolean}>} The line cut around the matches
         */
        pieces(text) {
            return markMatches(text, this.applied);
        },

        /**
         * Show the last error of the failed step as soon as its log is on screen.
         * @param {object} step Step
         * @param {?HTMLElement} box Its log, null when it closes
         * @returns {void}
         */
        keepBox(step, box) {
            if (!box || box.dataset.placed || this.searching || step.number !== this.failed?.number) {
                return;
            }
            box.dataset.placed = "true";
            const line = [ ...box.querySelectorAll(".ui-steps__line--error") ].at(-1);
            if (line) {
                box.scrollTop = line.offsetTop - box.clientHeight / 2;
            }
        },
    },
};
</script>

<style scoped>
.ui-steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
}

.ui-steps__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
}

.ui-steps__title {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-steps__search {
    flex: 0 1 18rem;
}

.ui-steps__note,
.ui-steps__cut {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-steps__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid color-mix(in srgb, var(--color-down) 35%, transparent);
    border-radius: var(--radius-panel);
    font-size: var(--text-size-body-sm);
    color: var(--color-down);
}

.ui-steps__list {
    margin: 0;
    padding: var(--space-1);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
    list-style: none;
}

.ui-steps__list:empty {
    display: none;
}

.ui-steps__row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius-control);
    background: none;
    font: inherit;
    font-size: var(--text-size-body-sm);
    text-align: left;
    color: var(--text-primary);
}

.ui-steps__row--button {
    cursor: pointer;
}

.ui-steps__row--button:hover {
    background-color: var(--surface-hover);
}

.ui-steps__row:focus-visible,
.ui-steps__log:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: -2px;
}

.ui-steps__chevron {
    flex: none;
    width: 0.625rem;
    font-size: 0.625rem;
    color: var(--text-tertiary);
    transition: transform var(--duration-fast) var(--ease-out);
}

.ui-steps__chevron--open {
    transform: rotate(90deg);
}

.ui-steps__chevron--none {
    visibility: hidden;
}

.ui-steps__state {
    flex: none;
    width: 1rem;
    text-align: center;
    color: var(--text-tertiary);
}

.ui-steps__state--up {
    color: var(--color-up);
}

.ui-steps__state--down {
    color: var(--color-down);
}

.ui-steps__state--accent {
    color: var(--color-accent-400);
}

.ui-steps__spin {
    animation: ui-steps-spin 1s linear infinite;
}

@keyframes ui-steps-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (prefers-reduced-motion: reduce) {
    .ui-steps__spin {
        animation: none;
    }

    .ui-steps__chevron {
        transition: none;
    }
}

.ui-steps__name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}

.ui-steps__usual,
.ui-steps__time {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
}

.ui-steps__usual--slow {
    color: var(--color-pending);
}

.ui-steps__time {
    min-width: 4rem;
    text-align: right;
}

.ui-steps__body {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-1) var(--space-2);
}

.ui-steps__cut {
    padding: 0 var(--space-3);
}

.ui-steps__log {
    position: relative;
    max-height: 32rem;
    margin: 0;
    padding: var(--space-2) 0;
    overflow: auto;
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    line-height: 1.5;
    list-style: none;
}

.ui-steps__line {
    display: grid;
    grid-template-columns: 3.5rem minmax(0, 1fr);
    color: var(--text-primary);
}

.ui-steps__line:hover {
    background-color: var(--surface-hover);
}

.ui-steps__n {
    padding-right: var(--space-3);
    text-align: right;
    color: var(--text-tertiary);
    user-select: none;
}

.ui-steps__text {
    padding-right: var(--space-3);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.ui-steps__text mark {
    padding: 0;
    border-radius: 2px;
    background-color: color-mix(in srgb, var(--color-pending) 40%, transparent);
    color: inherit;
}

.ui-steps__line--group {
    font-weight: 600;
}

.ui-steps__line--command {
    color: var(--color-accent-400);
}

.ui-steps__line--debug {
    color: var(--text-secondary);
}

.ui-steps__line--error {
    background-color: color-mix(in srgb, var(--color-down) 12%, transparent);
    color: var(--color-down);
}

.ui-steps__line--warning {
    background-color: color-mix(in srgb, var(--color-pending) 10%, transparent);
    color: var(--color-pending);
}

.ui-steps__sr-only {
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

@media (max-width: 720px) {
    .ui-steps__search {
        flex-basis: 100%;
    }

    .ui-steps__row {
        flex-wrap: wrap;
    }

    .ui-steps__name {
        flex-basis: 50%;
    }

    .ui-steps__line {
        grid-template-columns: 2.5rem minmax(0, 1fr);
    }

    .ui-steps__n {
        padding-right: var(--space-2);
    }
}
</style>
