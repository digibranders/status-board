<template>
    <transition name="slide-fade" appear>
        <div class="ui-incidents">
            <PageHeader :title="$t('Incidents')">
                <template #leading>
                    <StatusDot :state="ongoingCount > 0 ? 'down' : 'up'" />
                </template>
                <template #meta>
                    {{ summary }}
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
                    v-else-if="incidents.length === 0"
                    icon="check"
                    :title="$t('No incidents yet')"
                    :description="$t('noIncidentsText')"
                />

                <EmptyState
                    v-else-if="visible.length === 0"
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
                            <tr v-for="incident in visible" :key="incident.id">
                                <td class="ui-incidents__monitor">
                                    <router-link :to="`/dashboard/${incident.monitorID}`">
                                        {{ monitorName(incident.monitorID) }}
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
                                        v-if="!incident.resolvedAt && unacknowledged(incident)"
                                        size="sm"
                                        variant="secondary"
                                        data-testid="acknowledge-incident"
                                        @click="acknowledge(incident.id)"
                                    >
                                        {{ $t("Acknowledge") }}
                                    </AppButton>
                                    <AppButton
                                        v-if="!incident.resolvedAt && unacknowledged(incident) && !isSnoozed(unacknowledged(incident))"
                                        size="sm"
                                        variant="secondary"
                                        data-testid="snooze-incident"
                                        @click="snooze(incident.id)"
                                    >
                                        {{ $t("Snooze 1 h") }}
                                    </AppButton>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <p v-if="!loading && incidents.length > 0" class="ui-incidents__note">
                    {{ $t("incidentsNote", { count: eventCount }) }}
                </p>
            </AppCard>
        </div>
    </transition>
</template>

<script>
import dayjs from "dayjs";
import { deriveIncidents } from "../util-incidents";

const PAGE_SIZE = 100;
const MAX_EVENTS = 1000;

export default {
    data() {
        return {
            events: [],
            loading: true,
            search: "",
            filter: "all",
            now: dayjs(),
            nowTimer: null,
            unmounted: false,
        };
    },
    computed: {
        filterOptions() {
            return [
                { value: "all",
                    label: this.$t("All") },
                { value: "ongoing",
                    label: this.$t("Ongoing") },
                { value: "resolved",
                    label: this.$t("Resolved") },
            ];
        },

        eventCount() {
            return this.events.length;
        },

        incidents() {
            return deriveIncidents(this.events).filter((incident) => this.$root.monitorList[incident.monitorID]);
        },

        ongoingCount() {
            return this.incidents.filter((incident) => !incident.resolvedAt).length;
        },

        summary() {
            if (this.loading) {
                return "";
            }
            return this.$t("incidentsSummary", { ongoing: this.ongoingCount, total: this.incidents.length });
        },

        visible() {
            const needle = this.search.trim().toLowerCase();
            return this.incidents.filter((incident) => {
                if (this.filter === "ongoing" && incident.resolvedAt) {
                    return false;
                }
                if (this.filter === "resolved" && !incident.resolvedAt) {
                    return false;
                }
                if (!needle) {
                    return true;
                }
                return `${this.monitorName(incident.monitorID)} ${incident.cause}`.toLowerCase().includes(needle);
            });
        },
    },
    mounted() {
        this.nowTimer = setInterval(() => {
            this.now = dayjs();
        }, 30000);
        this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);
        this.loadEvents();
    },
    beforeUnmount() {
        this.unmounted = true;
        clearInterval(this.nowTimer);
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);
    },
    methods: {
        /**
         * Load important heartbeat events page by page, newest first, up to MAX_EVENTS.
         * @returns {void}
         */
        loadEvents() {
            const collected = [];
            const next = (offset) => {
                this.$root.getSocket().emit("monitorImportantHeartbeatListPaged", null, offset, PAGE_SIZE, (res) => {
                    if (this.unmounted) {
                        return;
                    }
                    if (!res || !res.ok) {
                        this.loading = false;
                        return;
                    }
                    collected.push(...res.data);
                    if (res.data.length === PAGE_SIZE && collected.length < MAX_EVENTS) {
                        next(offset + PAGE_SIZE);
                    } else {
                        this.events = collected;
                        this.loading = false;
                    }
                });
            };
            next(0);
        },

        /**
         * Keep the list live: add events that arrive while the page is open.
         * @param {object} heartbeat Important heartbeat
         * @returns {void}
         */
        onNewImportantHeartbeat(heartbeat) {
            this.events = [ heartbeat, ...this.events ];
        },

        /**
         * @param {object} incident Incident row
         * @returns {?object} The alarmState entry when the incident is open and nobody acknowledged it, otherwise null
         */
        unacknowledged(incident) {
            return this.$root.alarmState.incidents.find((entry) => entry.incidentKey === incident.id && !entry.ackedAt) ?? null;
        },

        /**
         * @param {object} entry Entry of the alarmState incidents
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
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        monitorName(monitorID) {
            return this.$root.monitorList[monitorID]?.name ?? "";
        },

        startedText(incident) {
            return this.$root.toDayjs(incident.startedAt).from(this.now);
        },

        /**
         * How long the incident lasted, or has lasted so far when it is ongoing.
         * @param {import("../util-incidents").Incident} incident Incident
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

.ui-incidents__note {
    margin: var(--space-4) 0 0;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}
</style>
