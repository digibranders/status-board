<template>
    <transition name="slide-fade" appear>
        <div>
            <Skeleton v-if="loading" height="14rem" />

            <EmptyState v-else-if="!incident" icon="search" :title="$t('Incident not found')">
                <AppButton variant="secondary" to="/incidents">{{ $t("Back to incidents") }}</AppButton>
            </EmptyState>

            <template v-else>
                <header class="ui-incident__header">
                    <nav aria-label="Breadcrumb">
                        <router-link to="/incidents">{{ $t("Incidents") }}</router-link>
                        <span>/</span>
                        <router-link :to="`/dashboard/${incident.monitorId}`">{{ incident.monitorName }}</router-link>
                    </nav>
                    <h1>
                        <StatusDot :state="dotState" />
                        {{ headline }}
                    </h1>
                    <p class="ui-incident__cause">{{ incident.cause }}</p>
                    <div class="ui-incident__facts">
                        <AppBadge :variant="incident.resolvedAt ? 'up' : 'down'">
                            {{ incident.resolvedAt ? $t("Resolved") : $t("Ongoing") }}
                        </AppBadge>
                        <AppBadge v-if="incident.confirmState === 'local'" variant="pending">
                            {{ $t("incidentOnlyHere") }}
                        </AppBadge>
                        <AppBadge v-else-if="incident.confirmState === 'confirmed'" variant="neutral">
                            {{ $t("incidentConfirmed") }}
                        </AppBadge>
                        <span :title="$root.datetime(incident.startedAt)">
                            {{ $t("incidentStarted", { time: ago(incident.startedAt) }) }}
                        </span>
                    </div>
                    <div class="ui-incident__actions">
                        <template v-if="$root.canRespond && !incident.resolvedAt && !incident.ackedAt">
                            <AppButton variant="primary" @click="act('acknowledgeIncident', 'Incident acknowledged')">
                                <template #icon><font-awesome-icon icon="check" /></template>
                                {{ $t("Acknowledge") }}
                            </AppButton>
                            <AppButton
                                variant="secondary"
                                @click="act('snoozeIncident', 'Incident snoozed for 1 hour', 60)"
                            >
                                {{ $t("Snooze 1 h") }}
                            </AppButton>
                        </template>
                        <AppButton variant="secondary" @click="copyForAi">
                            <template #icon><font-awesome-icon icon="copy" /></template>
                            {{ $t("incidentCopyForAi") }}
                        </AppButton>
                        <AppButton
                            v-if="$root.canEdit"
                            variant="secondary"
                            :loading="asking"
                            :disabled="awaitingSummary"
                            @click="askForSummary"
                        >
                            {{ awaitingSummary ? $t("incidentSummaryAwaited") : $t("incidentAskSummary") }}
                        </AppButton>
                    </div>
                </header>

                <div class="ui-incident__layout">
                    <main>
                        <section class="ui-incident__panel">
                            <h2>{{ $t("incidentWhatWeSaw") }}</h2>
                            <p v-if="seen.length === 0 && !detail.evidence?.body && !screenshot" class="ui-incident__quiet">
                                {{ $t("incidentNoEvidence") }}
                            </p>
                            <dl v-if="seen.length > 0" class="ui-incident__pairs">
                                <template v-for="[name, value] in seen" :key="name">
                                    <dt>{{ name }}</dt>
                                    <dd>{{ value }}</dd>
                                </template>
                            </dl>
                            <template v-if="detail.evidence?.body">
                                <h3>{{ $t("incidentResponseBody") }}</h3>
                                <pre>{{ detail.evidence.body }}</pre>
                            </template>
                            <template v-if="screenshot">
                                <h3>{{ $t("incidentScreenshot") }}</h3>
                                <a :href="screenshot" target="_blank" rel="noopener noreferrer">
                                    <img class="ui-incident__shot" :src="screenshot" :alt="$t('incidentScreenshot')" />
                                </a>
                            </template>
                        </section>

                        <section v-for="event in withLog" :key="`l${event.id}`" class="ui-incident__panel">
                            <h2>{{ $t("incidentUnitLog", { unit: event.detail, server: event.serverName }) }}</h2>
                            <pre>{{ event.log }}</pre>
                        </section>

                        <section class="ui-incident__panel">
                            <h2>{{ $t("Timeline") }}</h2>
                            <ol class="ui-incident__timeline">
                                <li v-for="entry in timeline" :key="entry.id" :class="`ui-incident__entry--${entry.tone}`">
                                    <div>
                                        <strong>{{ entry.label }}</strong>
                                        <time :title="$root.datetime(entry.at)">{{ clock(entry.at) }}</time>
                                    </div>
                                    <!-- eslint-disable-next-line vue/no-v-html -->
                                    <div v-if="entry.html" class="ui-incident__markdown" v-html="entry.html" />
                                    <pre v-else-if="entry.kind === 'route'">{{ entry.body }}</pre>
                                    <p v-else-if="entry.kind === 'ai_asked' && entry.body">
                                        <a :href="entry.body" target="_blank" rel="noopener noreferrer">{{ $t("incidentOpenSession") }}</a>
                                    </p>
                                    <p v-else-if="entry.body" :class="{ 'ui-incident__summary': entry.kind === 'ai_summary' }">{{ entry.body }}</p>
                                </li>
                            </ol>
                            <form v-if="$root.canRespond" class="ui-incident__note" @submit.prevent="addNote">
                                <AppTextarea
                                    v-model="note"
                                    :label="noteKind === 'postmortem' ? $t('Post-mortem') : $t('Add a note')"
                                    :help="$t('incidentNoteHelp')"
                                    :rows="noteKind === 'postmortem' ? 10 : 3"
                                    maxlength="10000"
                                />
                                <div class="ui-incident__note-actions">
                                    <SegmentedControl
                                        v-model="noteKind"
                                        :label="$t('Kind of note')"
                                        :options="[
                                            { value: 'comment', label: $t('Note') },
                                            { value: 'postmortem', label: $t('Post-mortem') },
                                        ]"
                                    />
                                    <AppButton
                                        size="sm"
                                        variant="secondary"
                                        type="submit"
                                        :loading="saving"
                                        :disabled="!note.trim()"
                                    >
                                        {{ $t("Save") }}
                                    </AppButton>
                                </div>
                            </form>
                        </section>
                    </main>

                    <aside>
                        <section class="ui-incident__panel">
                            <h2>{{ $t("Facts") }}</h2>
                            <dl class="ui-incident__pairs">
                                <dt>{{ $t("Length") }}</dt>
                                <dd>{{ length }}</dd>
                                <dt>{{ $t("alertSeverity") }}</dt>
                                <dd>{{ severityLabel }}</dd>
                                <dt>{{ $t("incidentLast30Days") }}</dt>
                                <dd>{{ detail.similar }}</dd>
                                <template v-if="detail.statusPages.length > 0">
                                    <dt>{{ $t("Status Pages") }}</dt>
                                    <dd>
                                        <a
                                            v-for="page in detail.statusPages"
                                            :key="page.slug"
                                            :href="`/status/${page.slug}`"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >{{ page.title }}</a>
                                    </dd>
                                    <dt>{{ $t("incidentDraft") }}</dt>
                                    <dd>
                                        <a
                                            v-for="page in detail.statusPages"
                                            :key="page.slug"
                                            :href="`/status/${page.slug}?edit&draft=${incident.id}`"
                                        >{{ page.title }}</a>
                                    </dd>
                                </template>
                            </dl>
                        </section>

                        <section v-if="detail.runbook" class="ui-incident__panel">
                            <h2>{{ $t("Runbook") }}</h2>
                            <!-- eslint-disable-next-line vue/no-v-html -->
                            <div class="ui-incident__markdown" v-html="markdown(detail.runbook)" />
                        </section>

                        <section class="ui-incident__panel">
                            <h2>{{ $t("incidentSameTime") }}</h2>
                            <p v-if="!anythingNearby" class="ui-incident__quiet">{{ $t("incidentNothingNearby") }}</p>
                            <ul v-else class="ui-incident__nearby">
                                <li v-for="other in detail.nearby" :key="`o${other.id}`">
                                    <font-awesome-icon icon="heartbeat" />
                                    <router-link :to="`/incidents/${other.id}`">{{ other.monitorName }}</router-link>
                                </li>
                                <li v-for="issue in detail.errors" :key="`i${issue.id}`">
                                    <font-awesome-icon icon="bug" />
                                    <router-link :to="`/errors/${issue.id}`">{{ issue.title }}</router-link>
                                    <AppBadge v-if="issue.traced">{{ $t("incidentTraced") }}</AppBadge>
                                </li>
                                <li v-for="event in detail.serverEvents" :key="`s${event.id}`">
                                    <font-awesome-icon icon="server" />
                                    <span>{{ event.serverName }}: {{ event.detail || event.kind }}</span>
                                </li>
                            </ul>
                        </section>
                    </aside>
                </div>
            </template>
        </div>
    </transition>
</template>

<script>
import dayjs from "dayjs";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { incidentMarkdown } from "../util-incident-report";
import { getResBaseURL } from "../util-frontend";

const LABELS = {
    failed: "incidentEventFailed",
    confirmed: "incidentEventConfirmed",
    local: "incidentEventLocal",
    grouped: "incidentEventGrouped",
    escalated: "incidentEventEscalated",
    route: "incidentEventRoute",
    recovered: "incidentEventRecovered",
    acknowledged: "Acknowledged",
    comment: "Note",
    postmortem: "Post-mortem",
    ai_asked: "incidentEventAiAsked",
    ai_summary: "incidentEventAiSummary",
};
// The server lets people ask again after this time
const SUMMARY_WAIT_MINUTES = 10;
const TONES = { failed: "down", undelivered: "down", local: "pending", recovered: "up" };

export default {
    data() {
        return {
            loading: true,
            saving: false,
            asking: false,
            detail: null,
            note: "",
            noteKind: "comment",
            now: dayjs(),
            timer: null,
        };
    },
    computed: {
        incident() {
            return this.detail?.incident ?? null;
        },
        length() {
            const end = this.incident.resolvedAt ? this.$root.toDayjs(this.incident.resolvedAt) : this.now;
            return end.from(this.$root.toDayjs(this.incident.startedAt), true);
        },
        dotState() {
            if (this.incident.resolvedAt) {
                return "up";
            }
            return this.incident.kind === "slow" ? "pending" : "down";
        },
        headline() {
            const { kind, resolvedAt } = this.incident;
            const key = resolvedAt ? "incidentWas" : "incidentIs";
            return this.$t(`${key}${kind === "slow" ? "Slow" : "Down"}`, { length: this.length });
        },
        severityLabel() {
            const { severity } = this.incident;
            return this.$t(`severity${severity.charAt(0).toUpperCase()}${severity.slice(1)}`);
        },
        /** @returns {string[][]} Name and value of what the failed check recorded */
        seen() {
            const evidence = this.detail.evidence ?? {};
            return [
                [this.$t("incidentHttpStatus"), evidence.httpStatus],
                [this.$t("incidentErrorCode"), evidence.code],
                [this.$t("incidentCheckTook"), evidence.elapsedMs === undefined ? null : `${evidence.elapsedMs} ms`],
                [this.$t("incidentAddress"), evidence.address],
                ...Object.entries(evidence.headers ?? {}),
            ].filter(([, value]) => value !== null && value !== undefined);
        },
        /** @returns {string} Address of what the browser saw, which people limited to brands may not load */
        screenshot() {
            const name = this.detail.evidence?.screenshot;
            return typeof name === "string" && !this.$root.access.brands ? `${getResBaseURL()}/screenshots/${name}` : "";
        },
        timeline() {
            return this.detail.timeline.map((entry) => {
                const written = entry.kind === "comment" || entry.kind === "postmortem";
                const delivery = { delivered: "incidentDelivered", undelivered: "incidentUndelivered" }[entry.kind];
                const label = delivery ? this.$t(delivery, { channel: entry.channel }) : this.$t(LABELS[entry.kind]);
                return {
                    ...entry,
                    label: entry.user ? `${label}, ${entry.user}` : label,
                    tone: TONES[entry.kind] ?? "info",
                    html: written ? this.markdown(entry.body) : "",
                    body: entry.kind === "confirmed" || entry.kind === "local" ? this.places(entry.body) : entry.body,
                };
            });
        },
        /** @returns {boolean} Was a summary asked for a short while ago and has not come yet? */
        awaitingSummary() {
            const last = this.detail.timeline.filter(({ kind }) => kind === "ai_asked" || kind === "ai_summary").at(-1);
            return last?.kind === "ai_asked" && this.now.diff(this.$root.toDayjs(last.at), "minute") < SUMMARY_WAIT_MINUTES;
        },
        /** @returns {object[]} Services that failed around the same time and sent their last log lines */
        withLog() {
            return this.detail.serverEvents.filter(({ log }) => log);
        },
        anythingNearby() {
            return this.detail.nearby.length + this.detail.errors.length + this.detail.serverEvents.length > 0;
        },
    },
    watch: {
        "$route.params.incidentId"() {
            this.loading = true;
            this.load();
        },
    },
    mounted() {
        this.timer = setInterval(() => {
            this.now = dayjs();
        }, 30000);
        this.$root.getSocket().on("outagesChanged", this.load);
        this.load();
    },
    beforeUnmount() {
        clearInterval(this.timer);
        this.$root.getSocket().off("outagesChanged", this.load);
    },
    methods: {
        load() {
            const id = this.$route.params.incidentId;
            this.$root.getSocket().emit("getOutage", id, (res) => {
                // Another incident may have been opened while this one loaded
                if (id !== this.$route.params.incidentId) {
                    return;
                }
                this.loading = false;
                this.detail = res.ok ? res : null;
            });
        },
        /**
         * @param {string} event Socket event
         * @param {string} message Text to show when it worked
         * @param {...any} args Further arguments of the event
         * @returns {void}
         */
        act(event, message, ...args) {
            this.$root.getSocket().emit(event, this.incident.incidentKey, ...args, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t(message));
                    this.load();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
        addNote() {
            this.saving = true;
            this.$root.getSocket().emit("addOutageNote", this.incident.id, this.noteKind, this.note, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.note = "";
                    this.load();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
        askForSummary() {
            this.asking = true;
            this.$root.getSocket().emit("askIncidentSummary", this.incident.id, (res) => {
                this.asking = false;
                if (res.ok) {
                    this.load();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
        async copyForAi() {
            try {
                await navigator.clipboard.writeText(incidentMarkdown(this.detail));
                this.$root.toastSuccess(this.$t("Copied to clipboard!"));
            } catch {
                this.$root.toastError(this.$t("incidentCopyFailed"));
            }
        },
        markdown(text) {
            return DOMPurify.sanitize(marked(text));
        },
        /**
         * @param {string} body Stored answers of the other locations
         * @returns {string} One line, such as "Paris, FR: 200. Mumbai, IN: no answer"
         */
        places(body) {
            return JSON.parse(body)
                .map((place) => `${place.place}: ${place.status ?? this.$t("incidentNoAnswer")}`)
                .join(". ");
        },
        ago(time) {
            return this.$root.toDayjs(time).from(this.now);
        },
        clock(time) {
            return this.$root.toDayjs(time).format("HH:mm:ss");
        },
    },
};
</script>

<style scoped>
.ui-incident__header {
    margin-bottom: var(--space-5);
}

.ui-incident__header nav {
    display: flex;
    gap: var(--space-2);
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-incident__header h1 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    font-size: 1.375rem;
    font-weight: 600;
}

.ui-incident__cause {
    margin: 0.125rem 0 var(--space-3);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-incident__facts,
.ui-incident__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-incident__actions {
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border-subtle);
}

.ui-incident__layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: var(--space-4);
}

.ui-incident__panel {
    margin-bottom: var(--space-4);
    padding: 1rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-incident__panel h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    font-weight: 600;
}

.ui-incident__panel h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--text-size-body-sm);
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-incident__panel pre {
    max-height: 18rem;
    margin: 0;
    padding: var(--space-3);
    overflow: auto;
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    font-family: var(--font-mono);
    font-size: var(--text-size-caption);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.ui-incident__timeline pre {
    margin: var(--space-2) 0;
    white-space: pre;
    overflow-wrap: normal;
}

.ui-incident__shot {
    width: 100%;
    height: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
}

.ui-incident__quiet {
    margin: 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-incident__pairs {
    display: grid;
    grid-template-columns: minmax(6rem, 9rem) minmax(0, 1fr);
    gap: 0.5rem var(--space-3);
    margin: 0;
    font-size: var(--text-size-body-sm);
}

.ui-incident__pairs dt {
    font-weight: 400;
    color: var(--text-tertiary);
}

.ui-incident__pairs dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.ui-incident__pairs dd a {
    display: block;
}

.ui-incident__timeline {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-incident__timeline li {
    margin-left: 0.25rem;
    padding: 0 0 var(--space-3) var(--space-4);
    border-left: 2px solid var(--border-default);
}

.ui-incident__timeline li.ui-incident__entry--down {
    border-left-color: var(--color-down);
}

.ui-incident__timeline li.ui-incident__entry--pending {
    border-left-color: var(--color-pending);
}

.ui-incident__timeline li.ui-incident__entry--up {
    border-left-color: var(--color-up);
}

.ui-incident__timeline li > div:first-child {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-incident__timeline time {
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
}

.ui-incident__timeline p {
    margin: 0;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-incident__timeline a {
    color: var(--color-accent-400);
    text-decoration: underline;
}

.ui-incident__timeline .ui-incident__summary {
    max-width: 65ch;
    white-space: pre-wrap;
    color: var(--text-primary);
}

.ui-incident__note {
    margin-top: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border-subtle);
}

.ui-incident__note-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-top: var(--space-3);
}

.ui-incident__markdown {
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-incident__markdown :deep(p:last-child) {
    margin-bottom: 0;
}

.ui-incident__nearby {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-incident__nearby li {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    overflow-wrap: anywhere;
}

.ui-incident__nearby :deep(svg) {
    flex: none;
    width: 1rem;
    color: var(--text-tertiary);
}

@media (max-width: 1100px) {
    .ui-incident__layout {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
