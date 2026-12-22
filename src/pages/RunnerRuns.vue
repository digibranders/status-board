<template>
    <transition name="slide-fade" appear>
        <div class="ui-runs">
            <PageHeader :title="$t('Runners')" />

            <RunnersNav />

            <template v-if="loading">
                <Skeleton height="2.5rem" />
                <Skeleton height="16rem" />
            </template>

            <div v-else-if="error" class="ui-runs__error" role="alert">
                <span class="ui-runs__error-text">
                    <font-awesome-icon icon="exclamation-circle" aria-hidden="true" />
                    {{ error }}
                </span>
                <AppButton size="sm" variant="secondary" @click="load()">
                    {{ $t("Try again") }}
                </AppButton>
            </div>

            <EmptyState
                v-else-if="total === 0 && !filtered"
                icon="play"
                :title="$t('No runs yet')"
                :description="$t('runsEmptyText')"
            />

            <template v-else>
                <div class="ui-runs__filters">
                    <AppSelect
                        :model-value="options.repo || ALL"
                        :label="$t('Repository')"
                        :aria-label="$t('Repository')"
                        :options="repoOptions"
                        @update:model-value="setFilter('repo', $event)"
                    />
                    <AppSelect
                        :model-value="options.result || ALL"
                        :label="$t('Result')"
                        :aria-label="$t('Result')"
                        :options="resultOptions"
                        @update:model-value="setFilter('result', $event)"
                    />
                    <AppSelect
                        v-if="machines.length > 1"
                        :model-value="options.serverId ? String(options.serverId) : ALL"
                        :label="$t('Machine')"
                        :aria-label="$t('Machine')"
                        :options="machineOptions"
                        @update:model-value="setFilter('serverId', $event)"
                    />
                </div>

                <ul v-if="chips.length > 0" class="ui-runs__chips" :aria-label="$t('Active filters')">
                    <li v-for="chip in chips" :key="chip.key">
                        <button
                            type="button"
                            class="ui-runs__chip"
                            :aria-label="$t('Remove filter {name}', { name: chip.label })"
                            @click="removeChip(chip.key)"
                        >
                            <span class="ui-runs__chip-text">{{ chip.label }}</span>
                            <font-awesome-icon icon="times" aria-hidden="true" />
                        </button>
                    </li>
                </ul>

                <EmptyState
                    v-if="total === 0"
                    icon="search"
                    :title="$t('No runs match these filters')"
                >
                    <AppButton variant="secondary" @click="clearFilters">
                        {{ $t("Clear filters") }}
                    </AppButton>
                </EmptyState>

                <template v-else>
                    <div class="ui-runs__scroll" :aria-busy="busy">
                        <table class="ui-runs__table" :aria-label="$t('Runs list')">
                            <thead>
                                <tr>
                                    <th
                                        v-for="column in columns"
                                        :key="column.key"
                                        scope="col"
                                        :class="[`ui-runs__th--${column.key}`, { 'ui-runs__th--num': column.num }]"
                                        :aria-sort="ariaSort(column)"
                                    >
                                        <AppTooltip v-if="column.sort && column.tip" :text="$t('runsResourceTip')">
                                            <template #trigger>
                                                <button
                                                    type="button"
                                                    class="ui-runs__sort"
                                                    :aria-label="$t('runsSortBy', { column: $t(column.label) })"
                                                    @click="setSort(column.sort)"
                                                >
                                                    {{ $t(column.label) }}
                                                    <font-awesome-icon
                                                        :icon="sortIcon(column)"
                                                        class="ui-runs__sort-icon"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            </template>
                                        </AppTooltip>
                                        <button
                                            v-else-if="column.sort"
                                            type="button"
                                            class="ui-runs__sort"
                                            :aria-label="$t('runsSortBy', { column: $t(column.label) })"
                                            @click="setSort(column.sort)"
                                        >
                                            {{ $t(column.label) }}
                                            <font-awesome-icon
                                                :icon="sortIcon(column)"
                                                class="ui-runs__sort-icon"
                                                aria-hidden="true"
                                            />
                                        </button>
                                        <span v-else :class="{ 'ui-runs__sr-only': column.key === 'state' }">
                                            {{ $t(column.label) }}
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="run in runs" :key="run.id" class="ui-runs__row">
                                    <td class="ui-runs__td-state">
                                        <span class="ui-runs__state" :class="`ui-runs__state--${stateOf(run).tone}`">
                                            <font-awesome-icon :icon="stateOf(run).icon" aria-hidden="true" />
                                            <span class="ui-runs__sr-only">{{ $t(stateOf(run).label) }}</span>
                                        </span>
                                    </td>
                                    <td>
                                        <router-link :to="`/runners/runs/${run.id}`" class="ui-runs__link">
                                            <span class="ui-runs__repo">{{ run.repo }}</span>
                                            <span class="ui-runs__job">{{ run.jobName }}</span>
                                        </router-link>
                                    </td>
                                    <td class="ui-runs__muted ui-runs__branch">
                                        <span class="ui-runs__clip">{{ run.branch || "-" }}</span>
                                    </td>
                                    <td class="ui-runs__muted" :title="timeTitle(run)">{{ timeAgo(run) }}</td>
                                    <td
                                        class="ui-runs__num"
                                        :class="run.waited ? 'ui-runs__tone--pending' : 'ui-runs__muted'"
                                    >
                                        {{ seconds(run.waitSeconds) }}
                                    </td>
                                    <td class="ui-runs__num">
                                        {{ seconds(run.durationSeconds) }}
                                        <span v-if="ratioOf(run)" class="ui-runs__note ui-runs__tone--pending">
                                            {{ $t("{ratio} usual", { ratio: ratioOf(run) }) }}
                                        </span>
                                    </td>
                                    <td v-if="noResources(run)" colspan="2" class="ui-runs__muted ui-runs__none">
                                        {{ $t("No resource data") }}
                                    </td>
                                    <template v-else>
                                        <td class="ui-runs__num">{{ run.metricsFinal ? seconds(run.cpuSeconds) : "" }}</td>
                                        <td class="ui-runs__num">
                                            <template v-if="run.metricsFinal">
                                                {{ Number.isFinite(run.memPeak) ? bytes(run.memPeak) : "-" }}
                                                <span v-if="run.heavy && shareOf(run) !== null" class="ui-runs__note ui-runs__tone--down">
                                                    {{ $t("{share}% of RAM", { share: shareOf(run) }) }}
                                                </span>
                                            </template>
                                        </td>
                                    </template>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <nav class="ui-runs__pager" :aria-label="$t('Pages')">
                        <span class="ui-runs__range">{{ $t("runsRange", { from, to, total }) }}</span>
                        <AppButton size="sm" variant="secondary" :disabled="options.page <= 1" @click="goToPage(options.page - 1)">
                            {{ $t("Previous") }}
                        </AppButton>
                        <AppButton size="sm" variant="secondary" :disabled="to >= total" @click="goToPage(options.page + 1)">
                            {{ $t("Next") }}
                        </AppButton>
                    </nav>
                </template>
            </template>
        </div>
    </transition>
</template>

<script>
import RunnersNav from "../components/runners/RunnersNav.vue";
import { memShare, runDuration, runState, slowRatio } from "../util-runners";
import { formatBytes } from "../util-servers";
import servers from "../mixins/servers";

const RELOAD_DEBOUNCE_MS = 500;
const PAGE_SIZE = 50;
const ALL = "__all__";
const SORTS = [ "time", "duration", "cpu", "mem", "wait" ];
const FLAGS = [ "slow", "heavy", "waited" ];
const FLAG_LABELS = {
    slow: "Slow runs",
    heavy: "Heavy runs",
    waited: "Runs that waited",
};
const RESULTS = [ "success", "failure", "cancelled", "running", "queued" ];
const RESULT_LABELS = {
    success: "Passed",
    failure: "Failed",
    cancelled: "Cancelled",
    running: "Running",
    queued: "Waiting",
};

/**
 * @param {*} value A query value, which may be repeated in the address
 * @returns {?string} The first value when it is a string
 */
function firstString(value) {
    const one = Array.isArray(value) ? value[0] : value;
    return typeof one === "string" ? one : null;
}

/**
 * Read the address query, which is untrusted input, into list options.
 * @param {object} query Route query
 * @returns {{repo: ?string, result: ?string, serverId: ?number, flag: ?string, job: ?{workflow: string, job: string}, sort: string, dir: string, page: number}} Clean options
 */
function parseQuery(query) {
    const repo = firstString(query.repo);
    const result = firstString(query.result);
    const sort = firstString(query.sort);
    const flag = firstString(query.flag);
    const workflow = firstString(query.workflow);
    const jobName = firstString(query.job);
    const serverId = Number.parseInt(firstString(query.server), 10);
    const page = Number.parseInt(firstString(query.page), 10);
    return {
        repo: repo || null,
        result: RESULTS.includes(result) ? result : null,
        serverId: Number.isInteger(serverId) && serverId > 0 ? serverId : null,
        flag: FLAGS.includes(flag) ? flag : null,
        // A job needs all three names; without the repo or the workflow the keys mean nothing
        job: repo && workflow && jobName ? { workflow, job: jobName } : null,
        sort: SORTS.includes(sort) ? sort : "time",
        dir: firstString(query.dir) === "asc" ? "asc" : "desc",
        page: Number.isInteger(page) && page > 0 ? page : 1,
    };
}

/**
 * Write list options as an address query, leaving out defaults.
 * @param {object} options Options as parseQuery returns them
 * @returns {object} Route query
 */
function toQuery(options) {
    const query = {};
    if (options.repo) {
        query.repo = options.repo;
    }
    if (options.result) {
        query.result = options.result;
    }
    if (options.serverId) {
        query.server = String(options.serverId);
    }
    if (options.flag) {
        query.flag = options.flag;
    }
    if (options.job && options.repo) {
        query.workflow = options.job.workflow;
        query.job = options.job.job;
    }
    if (options.sort !== "time") {
        query.sort = options.sort;
    }
    if (options.dir !== "desc") {
        query.dir = options.dir;
    }
    if (options.page > 1) {
        query.page = String(options.page);
    }
    return query;
}

export default {
    name: "RunnerRuns",
    components: { RunnersNav },
    mixins: [ servers ],
    data() {
        return {
            ALL,
            loading: true,
            busy: false,
            loadedOnce: false,
            error: "",
            runs: [],
            total: 0,
            repos: [],
            machines: [],
            requestSeq: 0,
            reloadTimer: null,
            columns: [
                { key: "state", label: "Status" },
                { key: "what", label: "Repo and job" },
                { key: "branch", label: "Branch" },
                { key: "time", label: "Time", sort: "time" },
                { key: "wait", label: "Waited", sort: "wait", num: true },
                { key: "duration", label: "Duration", sort: "duration", num: true },
                { key: "cpu", label: "CPU time", sort: "cpu", num: true, tip: true },
                { key: "mem", label: "Peak memory", sort: "mem", num: true, tip: true },
            ],
        };
    },
    computed: {
        /**
         * Options for the request, read from the address.
         * @returns {object} Clean options
         */
        options() {
            return parseQuery(this.$route.query);
        },

        /**
         * Whether any filter narrows the list.
         * @returns {boolean} True when a filter is set
         */
        filtered() {
            return Boolean(this.options.repo || this.options.result || this.options.serverId || this.options.flag || this.options.job);
        },

        /**
         * Filters that are not a dropdown, each removable on its own.
         * @returns {Array<{key: string, label: string}>} Chips for the flag and the job
         */
        chips() {
            const chips = [];
            if (this.options.job) {
                chips.push({ key: "job", label: this.options.job.job });
            }
            if (this.options.flag) {
                chips.push({ key: "flag", label: this.$t(FLAG_LABELS[this.options.flag]) });
            }
            return chips;
        },

        /**
         * @returns {Array<{value: string, label: string}>} Repository choices
         */
        repoOptions() {
            return [ { value: ALL, label: this.$t("All repositories") }, ...this.repos.map((repo) => ({ value: repo, label: repo })) ];
        },

        /**
         * @returns {Array<{value: string, label: string}>} Result choices
         */
        resultOptions() {
            return [ { value: ALL, label: this.$t("All") }, ...RESULTS.map((value) => ({ value, label: this.$t(RESULT_LABELS[value]) })) ];
        },

        /**
         * @returns {Array<{value: string, label: string}>} Runner machine choices
         */
        machineOptions() {
            return [ { value: ALL, label: this.$t("All machines") }, ...this.machines.map((m) => ({ value: String(m.id), label: m.name })) ];
        },

        /**
         * @returns {number} Number of the first run on this page
         */
        from() {
            return (this.options.page - 1) * PAGE_SIZE + 1;
        },

        /**
         * @returns {number} Number of the last run on this page
         */
        to() {
            return this.from + this.runs.length - 1;
        },
    },
    watch: {
        "$route.query"() {
            // The address also changes when leaving for a run page, and that must not load.
            if (this.$route.path === "/runners/runs") {
                this.load();
            }
        },
    },
    mounted() {
        this.$root.emitter.on("ciRunsChanged", this.scheduleLoad);
        this.callServers("getFleet", { kind: "runners" })
            .then((fleet) => {
                this.machines = Array.isArray(fleet.servers) ? fleet.servers : [];
            })
            .catch(() => {
                // Without the list the machine filter stays hidden.
            });
        this.load();
    },
    beforeUnmount() {
        this.$root.emitter.off("ciRunsChanged", this.scheduleLoad);
        if (this.reloadTimer) {
            clearTimeout(this.reloadTimer);
            this.reloadTimer = null;
        }
    },
    methods: {
        /**
         * Fetch the page the address asks for. Only the newest request may change the screen.
         * @param {object} loadOptions Load options
         * @param {boolean} loadOptions.silent Keep the table as it is while refreshing
         * @returns {Promise<void>} Resolves when the request settles
         */
        load({ silent = false } = {}) {
            const seq = ++this.requestSeq;
            const options = this.options;
            if (!silent) {
                this.busy = true;
                this.error = "";
            }
            const request = { sort: options.sort, dir: options.dir, page: options.page };
            for (const key of [ "repo", "result", "serverId", "flag" ]) {
                if (options[key]) {
                    request[key] = options[key];
                }
            }
            if (options.job) {
                request.job = { repo: options.repo, workflowName: options.job.workflow, jobName: options.job.job };
            }
            return this.callServers("getCiRuns", request)
                .then((reply) => {
                    if (seq !== this.requestSeq) {
                        return;
                    }
                    this.runs = Array.isArray(reply.runs) ? reply.runs : [];
                    this.total = Number.isFinite(reply.total) ? reply.total : 0;
                    this.repos = Array.isArray(reply.repos) ? reply.repos : [];
                    this.error = "";
                    this.loadedOnce = true;
                    // A page past the end, after runs were cleared or a link was edited, goes to the last page.
                    if (this.runs.length === 0 && this.total > 0 && options.page > 1) {
                        this.navigate({ ...options, page: Math.ceil(this.total / PAGE_SIZE) }, true);
                    }
                })
                .catch((err) => {
                    if (seq === this.requestSeq && (!silent || !this.loadedOnce)) {
                        this.error = err?.message || this.$t("Failed to load runs");
                    }
                })
                .finally(() => {
                    if (seq === this.requestSeq) {
                        this.loading = false;
                        this.busy = false;
                    }
                });
        },

        /**
         * Debounce background reloads after a push event.
         * @returns {void}
         */
        scheduleLoad() {
            if (this.reloadTimer) {
                clearTimeout(this.reloadTimer);
            }
            this.reloadTimer = setTimeout(() => {
                this.reloadTimer = null;
                this.load({ silent: true });
            }, RELOAD_DEBOUNCE_MS);
        },

        /**
         * Put options in the address; the watcher loads the data.
         * @param {object} options New options
         * @param {boolean} replace Replace the history entry instead of adding one
         * @returns {void}
         */
        navigate(options, replace = false) {
            const target = { path: "/runners/runs", query: toQuery(options) };
            if (replace) {
                this.$router.replace(target);
            } else {
                this.$router.push(target);
            }
        },

        /**
         * Change one filter and go back to the first page.
         * @param {string} key repo, result or serverId
         * @param {string} value The chosen value, or ALL
         * @returns {void}
         */
        setFilter(key, value) {
            const next = { ...this.options, [key]: value === ALL ? null : value, page: 1 };
            if (key === "repo") {
                // The job belongs to the old repository
                next.job = null;
            }
            this.navigate(next);
        },

        /**
         * Remove one chip and go back to the first page.
         * @param {string} key job or flag
         * @returns {void}
         */
        removeChip(key) {
            this.navigate({ ...this.options, [key]: null, page: 1 });
        },

        /**
         * Sort by a column, or flip the direction when it is already the sort.
         * @param {string} sort Sort name
         * @returns {void}
         */
        setSort(sort) {
            const same = this.options.sort === sort;
            const dir = same && this.options.dir === "desc" ? "asc" : "desc";
            this.navigate({ ...this.options, sort, dir, page: 1 }, true);
        },

        /**
         * @param {number} page Page number from 1
         * @returns {void}
         */
        goToPage(page) {
            this.navigate({ ...this.options, page });
        },

        /**
         * Drop every filter and keep the sort.
         * @returns {void}
         */
        clearFilters() {
            this.navigate({ ...this.options, repo: null, result: null, serverId: null, flag: null, job: null, page: 1 });
        },

        /**
         * @param {{sort?: string}} column Column definition
         * @returns {?string} aria-sort value, only for the sorted column
         */
        ariaSort(column) {
            if (!column.sort || column.sort !== this.options.sort) {
                return null;
            }
            return this.options.dir === "asc" ? "ascending" : "descending";
        },

        /**
         * @param {{sort?: string}} column Column definition
         * @returns {string} Icon for the sort button
         */
        sortIcon(column) {
            if (column.sort !== this.options.sort) {
                return "arrows-alt-v";
            }
            return this.options.dir === "asc" ? "chevron-up" : "chevron-down";
        },

        /**
         * @param {object} run Run from the server
         * @returns {{tone: string, icon: string, label: string}} Status look
         */
        stateOf(run) {
            return runState(run);
        },

        /**
         * @param {object} run Run from the server
         * @returns {?string} How many times the usual duration, for a slow run
         */
        ratioOf(run) {
            return slowRatio(run);
        },

        /**
         * @param {object} run Run from the server
         * @returns {?number} Peak memory as a whole percent of RAM
         */
        shareOf(run) {
            const share = memShare(run.memPeak, run.memTotal);
            return share === null ? null : Math.round(share);
        },

        /**
         * A finished run that the host series did not cover.
         * @param {object} run Run from the server
         * @returns {boolean} True when the resource columns have nothing to show
         */
        noResources(run) {
            return Boolean(run.metricsFinal) && !Number.isFinite(run.cpuSeconds) && !Number.isFinite(run.memPeak);
        },

        /**
         * @param {?number} value Seconds
         * @returns {string} Compact duration, or a dash when unknown
         */
        seconds(value) {
            return runDuration(value);
        },

        /**
         * @param {number} value Bytes
         * @returns {string} Formatted size
         */
        bytes(value) {
            return formatBytes(value);
        },

        /**
         * @param {object} run Run from the server
         * @returns {?number} Unix seconds the run started, or was queued
         */
        timeOf(run) {
            return run.startedAt ?? run.queuedAt ?? null;
        },

        /**
         * @param {object} run Run from the server
         * @returns {string} Relative time, or a dash
         */
        timeAgo(run) {
            const t = this.timeOf(run);
            return t === null ? "-" : this.$root.toDayjs(t * 1000).fromNow();
        },

        /**
         * @param {object} run Run from the server
         * @returns {string} Full time for the title attribute
         */
        timeTitle(run) {
            const t = this.timeOf(run);
            return t === null ? "" : this.$root.toDayjs(t * 1000).format("YYYY-MM-DD HH:mm:ss");
        },
    },
};
</script>

<style scoped>
.ui-runs {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
    max-width: 100%;
}

.ui-runs :deep(.ui-page-header) {
    margin-bottom: 0;
}

.ui-runs__error {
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
    color: var(--text-primary);
}

.ui-runs__error-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-down);
}

.ui-runs__filters {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 14rem));
    gap: var(--space-3);
}

.ui-runs__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-runs__chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 100%;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-pill);
    background-color: var(--surface-raised);
    font: inherit;
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .ui-runs__chip {
        transition: none;
    }
}

.ui-runs__chip:hover {
    background-color: var(--surface-hover);
}

.ui-runs__chip:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-runs__chip-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-runs__scroll {
    overflow-x: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-runs__scroll[aria-busy="true"] {
    opacity: 0.6;
}

.ui-runs__table {
    width: 100%;
    min-width: 54rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-runs__table th {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-caption);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
    color: var(--text-secondary);
}

.ui-runs__table td {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    vertical-align: top;
}

.ui-runs__table tbody tr:last-child td {
    border-bottom: 0;
}

.ui-runs__th--num,
.ui-runs__num {
    text-align: right;
}

.ui-runs__th--num .ui-runs__sort {
    margin-left: auto;
}

.ui-runs__sort {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
}

.ui-runs__sort:hover,
.ui-runs__table th[aria-sort] .ui-runs__sort {
    color: var(--text-primary);
}

.ui-runs__sort:focus-visible,
.ui-runs__link:focus-visible {
    outline: 2px solid var(--color-accent-500);
    outline-offset: 2px;
}

.ui-runs__sort-icon {
    font-size: 0.7rem;
    color: var(--text-tertiary);
}

.ui-runs__table th[aria-sort] .ui-runs__sort-icon {
    color: var(--text-primary);
}

.ui-runs__row {
    position: relative;
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-runs__row:hover {
    background-color: var(--surface-hover);
}

.ui-runs__td-state {
    width: 1.75rem;
}

.ui-runs__state {
    color: var(--text-tertiary);
}

.ui-runs__state--up {
    color: var(--color-up);
}

.ui-runs__state--down {
    color: var(--color-down);
}

.ui-runs__state--pending {
    color: var(--color-pending);
}

.ui-runs__state--accent {
    color: var(--color-accent-400);
}

/* One tab stop per row: the link's box grows to cover the whole row. */
.ui-runs__link {
    display: flex;
    flex-direction: column;
    max-width: 22rem;
    color: var(--text-primary);
    text-decoration: none;
}

.ui-runs__link::after {
    content: "";
    position: absolute;
    inset: 0;
}

.ui-runs__repo,
.ui-runs__job,
.ui-runs__clip {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-runs__repo {
    font-weight: 600;
}

.ui-runs__job {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-runs__branch {
    max-width: 10rem;
}

.ui-runs__clip {
    display: block;
}

.ui-runs__muted {
    color: var(--text-secondary);
}

.ui-runs__num,
.ui-runs__none {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

.ui-runs__none {
    text-align: right;
}

.ui-runs__note {
    display: block;
    font-size: var(--text-size-caption);
}

.ui-runs__tone--pending {
    color: var(--color-pending);
}

.ui-runs__tone--down {
    color: var(--color-down);
}

.ui-runs__pager {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
}

.ui-runs__range {
    margin-right: var(--space-2);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-runs__sr-only {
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
</style>
