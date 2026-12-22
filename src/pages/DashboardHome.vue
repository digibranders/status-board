<template>
    <transition name="slide-fade" appear>
        <div v-if="$route.name === 'DashboardHome'" ref="tableContainer" class="ui-home">
            <PageHeader :title="$t('Overview')">
                <template #leading>
                    <StatusDot :state="overallState" />
                </template>
                <template #meta>
                    {{ headline }}
                </template>
            </PageHeader>

            <AppCard v-if="monitorCount === 0" class="ui-home__empty-card">
                <EmptyState
                    icon="heartbeat"
                    :title="$t('Monitor your first site')"
                    :description="$t('monitorFirstSiteText')"
                >
                    <AppButton variant="primary" to="/add">
                        <template #icon>
                            <font-awesome-icon icon="plus" />
                        </template>
                        {{ $t("Add New Monitor") }}
                    </AppButton>
                </EmptyState>
            </AppCard>

            <template v-else>
                <div class="ui-home__stats">
                    <StatTile
                        :label="$t('Monitors up')"
                        :value="`${$root.stats.up} / ${$root.stats.active}`"
                        :hint="$root.stats.pause > 0 ? $t('pausedCount', { count: $root.stats.pause }) : ''"
                        :tone="$root.stats.down > 0 ? 'down' : 'up'"
                    />
                    <StatTile :label="$t('Uptime (24h)')" :value="averageUptime" />
                    <StatTile
                        :label="$t('Open incidents')"
                        :value="String($root.stats.down)"
                        :tone="$root.stats.down > 0 ? 'down' : ''"
                    />
                    <StatTile :label="$t('Avg. response (24h)')" :value="averageResponse" />
                </div>

                <AppCard v-if="attentionList.length > 0" class="ui-home__block">
                    <template #header>
                        <h2 class="ui-home__block-title">{{ $t("Needs attention") }}</h2>
                    </template>
                    <ul class="ui-home__attention">
                        <li v-for="item in attentionList" :key="item.id">
                            <router-link :to="`/dashboard/${item.id}`" class="ui-home__attention-row">
                                <StatusDot :status="item.status" />
                                <span class="ui-home__attention-name">{{ item.name }}</span>
                                <span class="ui-home__attention-msg">{{ item.msg }}</span>
                                <span class="ui-home__attention-time">{{ item.duration }}</span>
                            </router-link>
                        </li>
                    </ul>
                </AppCard>

                <AppCard v-if="showGetStarted" class="ui-home__block">
                    <template #header>
                        <div class="ui-home__block-head">
                            <h2 class="ui-home__block-title">{{ $t("Get started") }}</h2>
                            <AppButton variant="ghost" size="sm" @click="dismissGetStarted">
                                {{ $t("Dismiss") }}
                            </AppButton>
                        </div>
                    </template>
                    <ul class="ui-home__steps">
                        <li v-for="step in getStartedSteps" :key="step.to" :class="{ 'ui-home__step--done': step.done }">
                            <router-link :to="step.to" class="ui-home__step">
                                <span class="ui-home__step-mark" aria-hidden="true">
                                    <font-awesome-icon v-if="step.done" icon="check" />
                                </span>
                                <span>{{ step.label }}</span>
                            </router-link>
                        </li>
                    </ul>
                </AppCard>

                <AppCard class="ui-home__block ui-home__table-card">
                    <template #header>
                        <div class="ui-home__block-head">
                            <h2 class="ui-home__block-title">{{ $t("Recent events") }}</h2>
                            <AppDropdownMenu v-if="$root.canEdit" align="end">
                                <template #trigger>
                                    <span>
                                        <AppButton variant="ghost" size="sm" :aria-label="$t('More actions')">
                                            <font-awesome-icon icon="ellipsis-h" />
                                        </AppButton>
                                    </span>
                                </template>
                                <AppMenuItem icon="trash" danger :disabled="clearingAllEvents" @select="clearAllEventsDialog">
                                    {{ $t("Clear All Events") }}
                                </AppMenuItem>
                            </AppDropdownMenu>
                        </div>
                    </template>
                    <div class="ui-home__table-scroll">
                        <table class="ui-home__table">
                            <thead>
                                <tr>
                                    <th v-if="showGroupColumn">{{ $t("Group Name") }}</th>
                                    <th class="ui-home__name-col">{{ $t("Name") }}</th>
                                    <th>{{ $t("Status") }}</th>
                                    <th>{{ $t("When") }}</th>
                                    <th>{{ $t("Message") }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(beat, index) in displayedRecords" :key="index">
                                    <td v-if="showGroupColumn">
                                        <router-link
                                            v-if="getGroupName(beat.monitorID)"
                                            :to="`/dashboard/${getGroupId(beat.monitorID)}`"
                                        >
                                            {{ getGroupName(beat.monitorID) }}
                                        </router-link>
                                        <span v-else class="ui-home__muted">-</span>
                                    </td>
                                    <td class="ui-home__name-col">
                                        <router-link :to="`/dashboard/${beat.monitorID}`">
                                            {{ $root.monitorList[beat.monitorID]?.name }}
                                        </router-link>
                                    </td>
                                    <td><Status :status="beat.status" /></td>
                                    <td :title="$root.datetime(beat.time)">{{ relativeTime(beat.time) }}</td>
                                    <td class="ui-home__msg">{{ beat.msg }}</td>
                                </tr>

                                <tr v-if="importantHeartBeatListLength === 0">
                                    <td :colspan="tableColumnCount" class="ui-home__empty">
                                        {{ $t("No important events") }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <div v-if="importantHeartBeatListLength > perPage" class="ui-home__pagination">
                        <pagination
                            v-model="page"
                            :records="importantHeartBeatListLength"
                            :per-page="perPage"
                            :options="paginationConfig"
                        />
                    </div>
                </AppCard>
            </template>
        </div>
    </transition>
    <Confirm
        ref="confirmClearEvents"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="clearAllEvents"
    >
        {{ $t("clearAllEventsMsg") }}
    </Confirm>
    <router-view ref="child" />
</template>

<script>
import Status from "../components/Status.vue";
import Pagination from "v-pagination-3";
import Confirm from "../components/Confirm.vue";
import dayjs from "dayjs";

const GET_STARTED_DISMISSED_KEY = "getStartedDismissed";
const STATUS_DOWN = 0;
const STATUS_PENDING = 2;

export default {
    components: {
        Status,
        Pagination,
        Confirm,
    },
    props: {
        calculatedHeight: {
            type: Number,
            default: 0,
        },
    },
    data() {
        return {
            page: 1,
            perPage: 25,
            initialPerPage: 25,
            paginationConfig: {
                hideCount: true,
                chunksNavigation: "scroll",
            },
            importantHeartBeatListLength: 0,
            displayedRecords: [],
            clearingAllEvents: false,
            now: dayjs(),
            nowTimer: null,
            getStartedDismissed: false,
        };
    },
    computed: {
        monitorCount() {
            return Object.keys(this.$root.monitorList).length;
        },

        /**
         * State used for the dot next to the page title.
         * @returns {string} down | pending | up | paused | unknown
         */
        overallState() {
            const stats = this.$root.stats;
            if (stats.down > 0) {
                return "down";
            }
            if (stats.pending > 0) {
                return "pending";
            }
            if (stats.active > 0) {
                return "up";
            }
            return this.monitorCount > 0 ? "paused" : "unknown";
        },

        headline() {
            const stats = this.$root.stats;
            if (this.monitorCount === 0) {
                return this.$t("No monitors yet");
            }
            if (stats.down > 0) {
                return this.$t("monitorsDownHeadline", { count: stats.down, total: stats.active });
            }
            if (stats.pending > 0) {
                return this.$t("monitorsRetryingHeadline", { count: stats.pending });
            }
            if (stats.active === 0) {
                return this.$t("All monitors are paused");
            }
            return this.$t("All systems operational");
        },

        averageUptime() {
            const values = [];
            for (const id in this.$root.monitorList) {
                const value = this.$root.uptimeList[`${id}_24`];
                if (this.$root.monitorList[id].active && typeof value === "number") {
                    values.push(value);
                }
            }
            if (values.length === 0) {
                return "-";
            }
            const mean = values.reduce((a, b) => a + b, 0) / values.length;
            return `${(Math.round(mean * 10000) / 100).toFixed(2)}%`;
        },

        averageResponse() {
            const values = [];
            for (const id in this.$root.monitorList) {
                const value = this.$root.avgPingList[id];
                if (this.$root.monitorList[id].active && typeof value === "number") {
                    values.push(value);
                }
            }
            if (values.length === 0) {
                return "-";
            }
            return `${Math.round(values.reduce((a, b) => a + b, 0) / values.length)} ms`;
        },

        /**
         * Down and retrying monitors, worst first, each with how long the state has lasted.
         * @returns {Array<{id: string, name: string, status: number, msg: string, duration: string}>} Rows
         */
        attentionList() {
            const rows = [];
            for (const id in this.$root.monitorList) {
                const monitor = this.$root.monitorList[id];
                const last = this.$root.lastHeartbeatList[id];
                if (!monitor.active || !last || (last.status !== STATUS_DOWN && last.status !== STATUS_PENDING)) {
                    continue;
                }
                const since = this.stateSince(id, last.status);
                const duration = since ? this.now.from(since, true) : "";
                const label = last.status === STATUS_DOWN ? "downFor" : "pendingFor";
                rows.push({
                    id,
                    name: monitor.name,
                    status: last.status,
                    msg: last.msg || "",
                    duration: duration ? this.$t(label, { duration }) : "",
                });
            }
            return rows.sort((a, b) => a.status - b.status);
        },

        getStartedSteps() {
            return [
                {
                    to: "/add",
                    label: this.$t("stepAddMonitor"),
                    done: this.monitorCount > 0,
                },
                {
                    to: "/settings/notifications",
                    label: this.$t("stepNotification"),
                    done: this.$root.notificationList.length > 0,
                },
                {
                    to: "/add-status-page",
                    label: this.$t("stepStatusPage"),
                    done: this.$root.statusPageList.length > 0,
                },
            ].filter(({ to }) => this.$root.canOpen(to));
        },

        showGetStarted() {
            return !this.getStartedDismissed && this.getStartedSteps.some((step) => !step.done);
        },

        showGroupColumn() {
            return Object.values(this.$root.monitorList).some((m) => m.parent != null);
        },
        tableColumnCount() {
            return this.showGroupColumn ? 5 : 4;
        },
    },
    watch: {
        perPage() {
            this.$nextTick(() => {
                this.getImportantHeartbeatListPaged();
            });
        },

        page() {
            this.getImportantHeartbeatListPaged();
        },
    },

    mounted() {
        try {
            this.getStartedDismissed = localStorage.getItem(GET_STARTED_DISMISSED_KEY) === "1";
        } catch (e) {
            this.getStartedDismissed = false;
        }
        this.nowTimer = setInterval(() => {
            this.now = dayjs();
        }, 30000);

        this.getImportantHeartbeatListLength();

        this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);

        this.initialPerPage = this.perPage;

        window.addEventListener("resize", this.updatePerPage);
        this.updatePerPage();
    },

    beforeUnmount() {
        clearInterval(this.nowTimer);
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);

        window.removeEventListener("resize", this.updatePerPage);
    },

    methods: {
        /**
         * Time the monitor entered its current status, from the heartbeats held in memory.
         * @param {string} monitorID Monitor ID
         * @param {number} status Current status
         * @returns {dayjs.Dayjs|null} Start of the current run, or null without heartbeats
         */
        stateSince(monitorID, status) {
            const beats = this.$root.heartbeatList[monitorID] || [];
            let since = null;
            for (let i = beats.length - 1; i >= 0 && beats[i].status === status; i--) {
                since = beats[i].time;
            }
            return since ? this.$root.toDayjs(since) : null;
        },

        /**
         * Human readable age of a heartbeat time ("5 minutes ago").
         * @param {string} time Heartbeat time
         * @returns {string} Relative time
         */
        relativeTime(time) {
            return this.$root.toDayjs(time).from(this.now);
        },

        /**
         * Hide the get started card for good (kept in localStorage when available).
         * @returns {void}
         */
        dismissGetStarted() {
            this.getStartedDismissed = true;
            try {
                localStorage.setItem(GET_STARTED_DISMISSED_KEY, "1");
            } catch (e) {
                // Storage can be blocked; the card then reappears on the next visit.
            }
        },

        /**
         * Returns the group (parent) name for a monitor, or empty string if none.
         * @param {number} monitorID - The monitor ID.
         * @returns {string} The group name or empty string.
         */
        getGroupName(monitorID) {
            const monitor = this.$root.monitorList[monitorID];
            if (!monitor || monitor.parent == null) {
                return "";
            }
            const parent = this.$root.monitorList[monitor.parent];
            return parent ? parent.name : "";
        },

        /**
         * Returns the group (parent) ID for a monitor, or null if none.
         * @param {number} monitorID - The monitor ID.
         * @returns {number|null} The group monitor ID or null.
         */
        getGroupId(monitorID) {
            const monitor = this.$root.monitorList[monitorID];
            return monitor && monitor.parent != null ? monitor.parent : null;
        },

        /**
         * Updates the displayed records when a new important heartbeat arrives.
         * @param {object} heartbeat - The heartbeat object received.
         * @returns {void}
         */
        onNewImportantHeartbeat(heartbeat) {
            if (this.page === 1) {
                this.displayedRecords.unshift(heartbeat);
                if (this.displayedRecords.length > this.perPage) {
                    this.displayedRecords.pop();
                }
                this.importantHeartBeatListLength += 1;
            }
        },

        /**
         * Retrieves the length of the important heartbeat list for all monitors.
         * @returns {void}
         */
        getImportantHeartbeatListLength() {
            this.$root.getSocket().emit("monitorImportantHeartbeatListCount", null, (res) => {
                if (res.ok) {
                    this.importantHeartBeatListLength = res.count;
                    this.getImportantHeartbeatListPaged();
                }
            });
        },

        /**
         * Retrieves the important heartbeat list for the current page.
         * @returns {void}
         */
        getImportantHeartbeatListPaged() {
            const offset = (this.page - 1) * this.perPage;
            this.$root.getSocket().emit("monitorImportantHeartbeatListPaged", null, offset, this.perPage, (res) => {
                if (res.ok) {
                    this.displayedRecords = res.data;
                }
            });
        },

        /**
         * Updates the number of items shown per page based on the available height.
         * @returns {void}
         */
        updatePerPage() {
            const tableContainer = this.$refs.tableContainer;
            if (!tableContainer) {
                return;
            }
            const tableContainerHeight = tableContainer.offsetHeight;
            const availableHeight = window.innerHeight - tableContainerHeight;
            const additionalPerPage = Math.floor(availableHeight / 58);

            if (additionalPerPage > 0) {
                this.perPage = Math.max(this.initialPerPage, this.perPage + additionalPerPage);
            } else {
                this.perPage = this.initialPerPage;
            }
        },

        clearAllEventsDialog() {
            this.$refs.confirmClearEvents.show();
        },
        clearAllEvents() {
            this.clearingAllEvents = true;
            const monitorIDs = Object.keys(this.$root.monitorList);
            let failed = 0;
            const total = monitorIDs.length;

            if (total === 0) {
                this.clearingAllEvents = false;
                this.$root.toastError(this.$t("No monitors found"));
                return;
            }

            monitorIDs.forEach((monitorID) => {
                this.$root.getSocket().emit("clearEvents", monitorID, (res) => {
                    if (!res || !res.ok) {
                        failed++;
                    }
                });
            });
            this.clearingAllEvents = false;
            this.page = 1;
            this.getImportantHeartbeatListLength();
            if (failed === 0) {
                this.$root.toastSuccess(this.$t("Events cleared successfully"));
            } else {
                this.$root.toastError(
                    this.$t("Could not clear events", {
                        failed,
                        total,
                    })
                );
            }
        },
    },
};
</script>

<style scoped>
.ui-home__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
    gap: 0.875rem;
    margin-bottom: var(--space-5);
}

.ui-home__block {
    margin-bottom: var(--space-5);
}

.ui-home__block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-home__block-title {
    margin: 0;
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-home__empty-card {
    margin-top: var(--space-2);
}

.ui-home__attention {
    margin: -0.5rem -0.75rem;
    padding: 0;
    list-style: none;
}

.ui-home__attention-row {
    display: grid;
    grid-template-columns: auto minmax(8rem, 14rem) 1fr auto;
    align-items: center;
    gap: var(--space-3);
    padding: 0.625rem 0.75rem;
    border-radius: var(--radius-control);
    color: var(--text-primary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-home__attention-row:hover {
    background-color: var(--surface-hover);
}

.ui-home__attention-name {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-home__attention-msg {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-home__attention-time {
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
    white-space: nowrap;
}

.ui-home__steps {
    display: grid;
    gap: var(--space-1);
    margin: -0.5rem -0.75rem;
    padding: 0;
    list-style: none;
}

.ui-home__step {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 0.625rem 0.75rem;
    border-radius: var(--radius-control);
    font-size: var(--text-size-body);
    color: var(--text-primary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-out);
}

.ui-home__step:hover {
    background-color: var(--surface-hover);
}

.ui-home__step-mark {
    display: grid;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    border: 1.5px solid var(--border-strong);
    border-radius: var(--radius-pill);
    font-size: 0.625rem;
    color: var(--surface-base);
}

.ui-home__step--done .ui-home__step-mark {
    border-color: var(--color-up);
    background-color: var(--color-up);
}

.ui-home__step--done .ui-home__step {
    color: var(--text-tertiary);
}

.ui-home__table-scroll {
    margin: -0.5rem -0.75rem 0;
    overflow-x: auto;
}

.ui-home__table {
    width: 100%;
    min-width: 32rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-home__table th {
    text-align: left;
    padding: 0.5rem 0.75rem;
    font-weight: 500;
    color: var(--text-tertiary);
    border-bottom: 1px solid var(--border-subtle);
    white-space: nowrap;
}

.ui-home__table td {
    padding: 0.625rem 0.75rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-home__table td:not(.ui-home__msg) {
    white-space: nowrap;
}

.ui-home__table tbody tr:hover td {
    background-color: var(--surface-hover);
}

.ui-home__name-col {
    min-width: 10rem;
}

.ui-home__table td :deep(a) {
    color: var(--text-primary);
    font-weight: 500;
    text-decoration: none;
}

.ui-home__table td :deep(a:hover) {
    color: var(--color-accent-400);
    text-decoration: underline;
}

.ui-home__msg {
    color: var(--text-secondary);
}

.ui-home__muted {
    color: var(--text-tertiary);
}

.ui-home__empty {
    text-align: center;
    color: var(--text-tertiary);
}

.ui-home__pagination {
    display: flex;
    justify-content: center;
    margin-top: 0.75rem;
}

@media (max-width: 640px) {
    .ui-home__attention-row {
        grid-template-columns: auto 1fr auto;
    }

    .ui-home__attention-msg {
        display: none;
    }
}
</style>
