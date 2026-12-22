<template>
    <transition name="slide-fade" appear>
        <div class="ui-incidents">
            <PageHeader :title="$t('Incidents')">
                <template #leading>
                    <StatusDot :state="ongoingCount > 0 ? 'down' : 'up'" />
                </template>
                <template #meta>
                    {{ summary }}
                    <template v-if="onCall">{{ $t("onCallNow", { name: onCall }) }}</template>
                </template>
            </PageHeader>

            <div class="ui-incidents__toolbar">
                <AppInput
                    v-model="search"
                    type="text"
                    class="ui-incidents__search"
                    :placeholder="$t('Search incidents')"
                    :aria-label="$t('Search incidents')"
                />
                <SegmentedControl v-model="filter" :options="filterOptions" :label="$t('Filter incidents')" />
            </div>

            <AppCard class="ui-incidents__card">
                <div v-if="loading" class="ui-incidents__skeleton">
                    <Skeleton v-for="n in 5" :key="n" height="2.5rem" />
                </div>

                <EmptyState
                    v-else-if="incidents.length === 0 && !search && filter === 'all'"
                    icon="check"
                    :title="$t('No incidents yet')"
                    :description="$t('noIncidentsText')"
                />

                <EmptyState
                    v-else-if="incidents.length === 0"
                    icon="search"
                    :title="$t('Nothing matches')"
                    :description="$t('noIncidentMatchText')"
                />

                <div v-else class="ui-incidents__scroll">
                    <table class="ui-incidents__table">
                        <thead>
                            <tr>
                                <th>{{ $t("Monitor") }}</th>
                                <th>{{ $t("Cause") }}</th>
                                <th>{{ $t("Started") }}</th>
                                <th>{{ $t("Length") }}</th>
                                <th>{{ $t("Status") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="incident in incidents" :key="incident.id">
                                <td class="ui-incidents__monitor">
                                    <router-link :to="`/incidents/${incident.id}`">
                                        {{ incident.monitorName }}
                                    </router-link>
                                </td>
                                <td class="ui-incidents__cause">{{ incident.cause || "-" }}</td>
                                <td :title="$root.datetime(incident.startedAt)">{{ startedText(incident) }}</td>
                                <td>{{ lengthText(incident) }}</td>
                                <td class="ui-incidents__status-cell">
                                    <AppBadge :variant="incident.resolvedAt ? 'up' : 'down'">
                                        {{ incident.resolvedAt ? $t("Resolved") : $t("Ongoing") }}
                                    </AppBadge>
                                    <AppButton
                                        v-if="$root.canRespond && !incident.resolvedAt && !incident.ackedAt"
                                        size="sm"
                                        variant="secondary"
                                        data-testid="acknowledge-incident"
                                        @click="acknowledge(incident.incidentKey)"
                                    >
                                        {{ $t("Acknowledge") }}
                                    </AppButton>
                                    <AppButton
                                        v-if="$root.canRespond && !incident.resolvedAt && !incident.ackedAt && !isSnoozed(incident)"
                                        size="sm"
                                        variant="secondary"
                                        data-testid="snooze-incident"
                                        @click="snooze(incident.incidentKey)"
                                    >
                                        {{ $t("Snooze 1 h") }}
                                    </AppButton>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <AppButton
                    v-if="nextBefore"
                    class="ui-incidents__more"
                    variant="secondary"
                    size="sm"
                    :loading="loadingMore"
                    @click="load(true)"
                >
                    {{ $t("Load more") }}
                </AppButton>
            </AppCard>
        </div>
    </transition>
</template>

<script>
import dayjs from "dayjs";
import { onCallAt } from "../util-oncall";

const PAGE_SIZE = 50;

export default {
    data() {
        return {
            incidents: [],
            nextBefore: null,
            open: 0,
            total: 0,
            loading: true,
            loadingMore: false,
            search: "",
            filter: "all",
            now: dayjs(),
            nowTimer: null,
            searchTimer: null,
            request: 0,
            rota: null,
        };
    },
    computed: {
        filterOptions() {
            return [
                { value: "all", label: this.$t("All") },
                { value: "open", label: this.$t("Ongoing") },
                { value: "resolved", label: this.$t("Resolved") },
            ];
        },

        /** @returns {string} Name of who has the turn, empty when nobody has */
        onCall() {
            const id = this.rota && onCallAt(this.rota.rota, this.now.valueOf());
            return this.rota?.people.find((person) => person.id === id)?.name ?? "";
        },

        summary() {
            return this.loading ? "" : this.$t("incidentsSummary", { ongoing: this.open, total: this.total });
        },
    },
    watch: {
        filter() {
            this.load();
        },
        search() {
            clearTimeout(this.searchTimer);
            this.searchTimer = setTimeout(() => this.load(), 250);
        },
    },
    mounted() {
        this.nowTimer = setInterval(() => {
            this.now = dayjs();
        }, 30000);
        this.$root.getSocket().on("outagesChanged", this.refresh);
        this.load();
        // Not shown to people limited to brands, whom the server refuses
        this.$root.getSocket().emit("getOnCall", (res) => {
            this.rota = res.ok ? res : null;
        });
    },
    beforeUnmount() {
        clearInterval(this.nowTimer);
        clearTimeout(this.searchTimer);
        this.$root.getSocket().off("outagesChanged", this.refresh);
    },
    methods: {
        /**
         * @param {boolean} more Add the next page instead of starting over
         * @returns {void}
         */
        load(more = false) {
            const request = ++this.request;
            this.loadingMore = more;
            const query = {
                state: this.filter,
                search: this.search,
                before: more ? this.nextBefore : null,
                // A refresh keeps the rows that were already loaded
                limit: more ? PAGE_SIZE : Math.max(PAGE_SIZE, Math.min(this.incidents.length, 100)),
            };
            this.$root.getSocket().emit("getOutages", query, (res) => {
                // Only the newest answer counts, an older search can arrive later
                if (request !== this.request) {
                    return;
                }
                this.loading = false;
                this.loadingMore = false;
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                    return;
                }
                this.incidents = more ? [...this.incidents, ...res.incidents] : res.incidents;
                this.nextBefore = res.nextBefore;
                this.open = res.open;
                this.total = res.total;
            });
        },

        refresh() {
            this.load();
        },

        /**
         * @param {object} entry Incident
         * @returns {boolean} True while the incident is snoozed
         */
        isSnoozed(entry) {
            return Boolean(entry.snoozedUntil) && this.$root.toDayjs(entry.snoozedUntil).isAfter(this.now);
        },

        /**
         * @param {string} incidentKey Key of the incident, "<monitorId>@<time>"
         * @returns {void}
         */
        snooze(incidentKey) {
            this.$root.getSocket().emit("snoozeIncident", incidentKey, 60, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("Incident snoozed for 1 hour"));
                    this.refresh();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * @param {string} incidentKey Key of the incident, "<monitorId>@<time>"
         * @returns {void}
         */
        acknowledge(incidentKey) {
            this.$root.getSocket().emit("acknowledgeIncident", incidentKey, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("Incident acknowledged"));
                    this.refresh();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        startedText(incident) {
            return this.$root.toDayjs(incident.startedAt).from(this.now);
        },

        /**
         * How long the incident lasted, or has lasted so far when it is ongoing.
         * @param {object} incident Incident
         * @returns {string} Human readable duration
         */
        lengthText(incident) {
            const start = this.$root.toDayjs(incident.startedAt);
            const end = incident.resolvedAt ? this.$root.toDayjs(incident.resolvedAt) : this.now;
            return end.from(start, true);
        },
    },
};
</script>

<style scoped>
.ui-incidents__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-incidents__search {
    flex: 1 1 14rem;
    max-width: 22rem;
}

.ui-incidents__skeleton {
    display: grid;
    gap: var(--space-3);
}

.ui-incidents__scroll {
    margin: -0.5rem -0.75rem 0;
    overflow-x: auto;
}

.ui-incidents__table {
    width: 100%;
    min-width: 40rem;
    border-collapse: collapse;
    font-size: var(--text-size-body-sm);
}

.ui-incidents__table th {
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
    text-align: left;
    font-weight: 500;
    color: var(--text-tertiary);
    white-space: nowrap;
}

.ui-incidents__table td {
    padding: 0.75rem;
    border-bottom: 1px solid var(--border-subtle);
    color: var(--text-primary);
    white-space: nowrap;
}

.ui-incidents__table tbody tr:hover td {
    background-color: var(--surface-hover);
}

.ui-incidents__monitor :deep(a) {
    font-weight: 500;
}

.ui-incidents__status-cell {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.ui-incidents__cause {
    max-width: 22rem;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-secondary);
}

.ui-incidents__more {
    margin-top: var(--space-4);
}
</style>
