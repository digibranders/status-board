<template>
    <transition ref="tableContainer" name="slide-fade" appear>
        <div v-if="$route.name === 'DashboardHome'" class="ui-home">
            <h1 class="ui-home__title">
                {{ $t("Quick Stats") }}
            </h1>

            <div class="ui-home__stats">
                <AppCard class="ui-home__stat">
                    <h3>{{ $t("Up") }}</h3>
                    <span class="ui-home__stat-value" :class="{ 'ui-home__stat-value--up': $root.stats.up > 0 }">
                        {{ $root.stats.up }}
                    </span>
                </AppCard>
                <AppCard class="ui-home__stat">
                    <h3>{{ $t("Down") }}</h3>
                    <span class="ui-home__stat-value" :class="{ 'ui-home__stat-value--down': $root.stats.down > 0 }">
                        {{ $root.stats.down }}
                    </span>
                </AppCard>
                <AppCard class="ui-home__stat">
                    <h3>{{ $t("Maintenance") }}</h3>
                    <span
                        class="ui-home__stat-value"
                        :class="{ 'ui-home__stat-value--maintenance': $root.stats.maintenance > 0 }"
                    >
                        {{ $root.stats.maintenance }}
                    </span>
                </AppCard>
                <AppCard class="ui-home__stat">
                    <h3>{{ $t("Unknown") }}</h3>
                    <span class="ui-home__stat-value">{{ $root.stats.unknown }}</span>
                </AppCard>
                <AppCard class="ui-home__stat">
                    <h3>{{ $t("pauseDashboardHome") }}</h3>
                    <span class="ui-home__stat-value">{{ $root.stats.pause }}</span>
                </AppCard>
            </div>

            <AppCard class="ui-home__table-card">
                <div class="ui-home__table-header">
                    <AppButton variant="danger" size="sm" :disabled="clearingAllEvents" @click="clearAllEventsDialog">
                        {{ $t("Clear All Events") }}
                    </AppButton>
                </div>
                <div class="ui-home__table-scroll">
                <table class="ui-home__table">
                    <thead>
                        <tr>
                            <th v-if="showGroupColumn">{{ $t("Group Name") }}</th>
                            <th class="ui-home__name-col">{{ $t("Name") }}</th>
                            <th>{{ $t("Status") }}</th>
                            <th>{{ $t("DateTime") }}</th>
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
                                <span v-else class="ui-home__muted">—</span>
                            </td>
                            <td class="ui-home__name-col">
                                <router-link :to="`/dashboard/${beat.monitorID}`">
                                    {{ $root.monitorList[beat.monitorID]?.name }}
                                </router-link>
                            </td>
                            <td><Status :status="beat.status" /></td>
                            <td><Datetime :value="beat.time" /></td>
                            <td>{{ beat.msg }}</td>
                        </tr>

                        <tr v-if="importantHeartBeatListLength === 0">
                            <td :colspan="tableColumnCount" class="ui-home__empty">
                                {{ $t("No important events") }}
                            </td>
                        </tr>
                    </tbody>
                </table>
                </div>

                <div class="ui-home__pagination">
                    <pagination
                        v-model="page"
                        :records="importantHeartBeatListLength"
                        :per-page="perPage"
                        :options="paginationConfig"
                    />
                </div>
            </AppCard>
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
import Datetime from "../components/Datetime.vue";
import Pagination from "v-pagination-3";
import Confirm from "../components/Confirm.vue";

export default {
    components: {
        Datetime,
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
        };
    },
    computed: {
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
        this.getImportantHeartbeatListLength();

        this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);

        this.initialPerPage = this.perPage;

        window.addEventListener("resize", this.updatePerPage);
        this.updatePerPage();
    },

    beforeUnmount() {
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);

        window.removeEventListener("resize", this.updatePerPage);
    },

    methods: {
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
.ui-home__title {
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--text-primary);
    margin-bottom: 1rem;
}

.ui-home__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.875rem;
    margin-bottom: 1.25rem;
}

.ui-home__stat {
    text-align: center;
}

.ui-home__stat h3 {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin: 0 0 0.5rem;
}

.ui-home__stat-value {
    display: block;
    font-size: 1.75rem;
    font-weight: 700;
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
}

.ui-home__stat-value--up {
    color: var(--color-up);
}

.ui-home__stat-value--down {
    color: var(--color-down);
}

.ui-home__stat-value--maintenance {
    color: var(--color-maintenance);
}

.ui-home__table-scroll {
    overflow-x: auto;
}

.ui-home__table-header {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 0.875rem;
}

.ui-home__table {
    width: 100%;
    min-width: 32rem;
    border-collapse: collapse;
    font-size: 0.8125rem;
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

.ui-home__table td:not(:last-child) {
    white-space: nowrap;
}

.ui-home__table tbody tr:hover td {
    background-color: var(--surface-hover);
}

.ui-home__name-col {
    min-width: 10rem;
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
</style>
