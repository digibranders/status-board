<template>
    <transition name="slide-fade" appear>
        <div>
            <Skeleton v-if="loading" height="14rem" />

            <EmptyState v-else-if="!issue" icon="search" :title="$t('Issue not found')">
                <AppButton variant="secondary" to="/errors">{{ $t("Back to errors") }}</AppButton>
            </EmptyState>

            <template v-else>
                <header class="ui-issue__header">
                    <nav aria-label="Breadcrumb">
                        <router-link to="/errors">{{ $t("Errors") }}</router-link>
                        <span>/</span>
                        <router-link :to="`/errors?project=${issue.projectId}`">{{ issue.projectName }}</router-link>
                    </nav>
                    <h1>{{ issue.type }}</h1>
                    <p class="ui-issue__value">{{ issue.value }}</p>
                    <div class="ui-issue__facts">
                        <AppBadge :variant="levelVariant(issue.level)">{{ issue.level }}</AppBadge>
                        <AppBadge v-if="!issue.handled" variant="down">{{ $t("Unhandled") }}</AppBadge>
                        <AppBadge :variant="statusVariant">{{ statusLabel }}</AppBadge>
                        <AppBadge v-if="issue.escalating" variant="down">{{ $t("Escalating") }}</AppBadge>
                        <span v-if="condition">{{ condition }}</span>
                        <span class="ui-issue__culprit">{{ issue.culprit }}</span>
                    </div>
                    <div class="ui-issue__actions">
                        <AppButton v-if="$root.canEdit && issue.status !== 'resolved'" variant="primary" @click="setStatus('resolved')">
                            <template #icon><font-awesome-icon icon="check" /></template>
                            {{ $t("Resolve") }}
                        </AppButton>
                        <AppButton
                            v-if="issue.status !== 'unresolved'"
                            variant="secondary"
                            @click="setStatus('unresolved')"
                        >
                            {{ $t("Reopen") }}
                        </AppButton>
                        <AppDropdownMenu v-if="$root.canEdit && issue.status !== 'ignored'">
                            <template #trigger>
                                <span>
                                    <AppButton variant="secondary">
                                        {{ $t("Ignore") }}
                                        <font-awesome-icon icon="chevron-down" />
                                    </AppButton>
                                </span>
                            </template>
                            <AppMenuItem
                                v-for="choice in ignoreChoices"
                                :key="choice.label"
                                @select="setStatus('ignored', { until: choice.until })"
                            >
                                {{ choice.label }}
                            </AppMenuItem>
                        </AppDropdownMenu>
                        <AppButton v-if="issue.prUrl" variant="secondary" :href="issue.prUrl" target="_blank" rel="noopener">
                            {{ $t("Open pull request") }}
                        </AppButton>
                        <AppButton variant="secondary" :disabled="!event" @click="copy(fixPrompt(issue, event))">
                            <template #icon><font-awesome-icon icon="copy" /></template>
                            {{ $t("Copy fix prompt") }}
                        </AppButton>
                        <AppDropdownMenu align="end">
                            <template #trigger>
                                <span>
                                    <AppButton variant="secondary" :aria-label="$t('More actions')">
                                        <font-awesome-icon icon="ellipsis-h" />
                                    </AppButton>
                                </span>
                            </template>
                            <AppMenuItem
                                v-if="$root.canEdit && issue.status !== 'resolved' && issue.lastRelease"
                                icon="check"
                                @select="setStatus('resolved', { nextRelease: true })"
                            >
                                {{ $t("Resolve in the next release") }}
                            </AppMenuItem>
                            <AppMenuItem v-if="issue.githubRepo" icon="external-link-alt" @select="openGithub">
                                {{ $t("Create GitHub issue") }}
                            </AppMenuItem>
                            <AppMenuItem icon="file" :disabled="!event" @select="copy(issueMarkdown(issue, event))">
                                {{ $t("Copy as Markdown") }}
                            </AppMenuItem>
                            <AppMenuItem v-if="$root.canEdit" icon="trash" danger @select="$refs.confirmDelete.show()">
                                {{ $t("Delete") }}
                            </AppMenuItem>
                        </AppDropdownMenu>
                    </div>
                </header>

                <div class="ui-issue__layout">
                    <main>
                        <section class="ui-issue__panel">
                            <h2>{{ $t("Events in the last 30 days") }}</h2>
                            <Sparkline
                                class="ui-issue__chart"
                                :points="daily"
                                :markers="markers"
                                :label="$t('Events in the last 30 days')"
                            />
                            <div class="ui-issue__axis">
                                <span>{{ $t("30 days ago") }}</span>
                                <span v-if="markers.length > 0">{{ $t("errorMarkersNote") }}</span>
                                <span>{{ $t("Today") }}</span>
                            </div>
                        </section>

                        <EmptyState v-if="!event" icon="info-circle" :title="$t('errorEventsExpired')" />

                        <template v-else>
                            <div class="ui-issue__nav">
                                <span>
                                    <strong>{{ $t("Event") }} {{ event.eventId.slice(0, 8) }}</strong>
                                    <span :title="ago(event.receivedAt)">{{ $root.datetime(event.receivedAt) }}</span>
                                </span>
                                <AppButton
                                    size="sm"
                                    variant="secondary"
                                    :disabled="!ids.first"
                                    @click="load(ids.first)"
                                >
                                    {{ $t("First") }}
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="secondary"
                                    :disabled="!ids.older"
                                    @click="load(ids.older)"
                                >
                                    {{ $t("Older") }}
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="secondary"
                                    :disabled="!ids.newer"
                                    @click="load(ids.newer)"
                                >
                                    {{ $t("Newer") }}
                                </AppButton>
                                <AppButton
                                    size="sm"
                                    variant="secondary"
                                    :disabled="!ids.latest"
                                    @click="load(ids.latest)"
                                >
                                    {{ $t("Latest") }}
                                </AppButton>
                            </div>

                            <section class="ui-issue__panel">
                                <h2>{{ $t("Highlights") }}</h2>
                                <dl class="ui-issue__pairs ui-issue__pairs--two">
                                    <template v-for="[name, value] in highlights" :key="name">
                                        <dt>{{ name }}</dt>
                                        <dd>{{ value }}</dd>
                                    </template>
                                </dl>
                            </section>

                            <section
                                v-for="(exception, index) in exceptions"
                                :key="`${ids.current}-${index}`"
                                class="ui-issue__panel"
                            >
                                <h2>{{ index === 0 ? $t("Stack trace") : $t("Caused by") }}</h2>
                                <h3>{{ exception.type }}</h3>
                                <pre class="ui-issue__message">{{ exception.value }}</pre>
                                <StackTrace v-if="exception.frames.length > 0" :frames="exception.frames" />
                            </section>

                            <section v-if="event.message && exceptions.length === 0" class="ui-issue__panel">
                                <h2>{{ $t("Message") }}</h2>
                                <pre class="ui-issue__message">{{ event.message }}</pre>
                            </section>

                            <section v-if="event.breadcrumbs.length > 0" class="ui-issue__panel">
                                <h2>{{ $t("Breadcrumbs") }}</h2>
                                <ol class="ui-issue__crumbs">
                                    <li v-for="(crumb, n) in crumbs" :key="n" :class="`ui-issue__crumb--${crumb.tone}`">
                                        <div>
                                            <strong>{{ crumb.category }}{{ crumb.repeats > 1 ? ` ×${crumb.repeats}` : "" }}</strong>
                                            <time>{{ crumb.time }}</time>
                                        </div>
                                        <p>{{ crumb.text }}</p>
                                    </li>
                                </ol>
                            </section>

                            <section v-for="group in groups" :key="group.title" class="ui-issue__panel">
                                <h2>{{ group.title }}</h2>
                                <dl class="ui-issue__pairs">
                                    <template v-for="[name, value] in group.pairs" :key="name">
                                        <dt>{{ name }}</dt>
                                        <dd>{{ text(value) }}</dd>
                                    </template>
                                </dl>
                            </section>
                        </template>
                    </main>

                    <aside>
                        <section class="ui-issue__panel ui-issue__counts">
                            <div>
                                <span>{{ $t("Events") }}</span>
                                <strong>{{ issue.count }}</strong>
                            </div>
                            <div>
                                <span>{{ $t("Users") }}</span>
                                <strong>{{ issue.users }}</strong>
                            </div>
                        </section>

                        <section v-if="$root.canEdit" class="ui-issue__panel ui-issue__owner">
                            <AppSelect
                                :model-value="issue.assigneeId ?? 'nobody'"
                                :label="$t('Assignee')"
                                :options="peopleOptions"
                                @update:model-value="setFields({ assigneeId: $event === 'nobody' ? '' : $event })"
                            />
                            <AppSelect
                                :model-value="issue.priority"
                                :label="$t('Priority')"
                                :options="priorityOptions"
                                @update:model-value="setFields({ priority: $event })"
                            />
                        </section>

                        <section class="ui-issue__panel">
                            <h2>{{ $t("Last seen") }}</h2>
                            <p :title="$root.datetime(issue.lastSeen)">{{ ago(issue.lastSeen) }}</p>
                            <small v-if="issue.lastRelease">
                                {{ $t("errorInRelease", { release: shortRelease(issue.lastRelease) }) }}
                            </small>
                            <h2>{{ $t("First seen") }}</h2>
                            <p :title="$root.datetime(issue.firstSeen)">{{ ago(issue.firstSeen) }}</p>
                            <small v-if="issue.firstRelease">
                                {{ $t("errorInRelease", { release: shortRelease(issue.firstRelease) }) }}
                            </small>
                        </section>

                        <section v-if="suspects?.commitUrl" class="ui-issue__panel ui-issue__cause">
                            <h2>{{ $t("errorLikelyCause") }}</h2>
                            <ul v-if="suspects.commits?.length > 0" class="ui-issue__activity">
                                <li v-for="commit in suspects.commits" :key="commit.sha">
                                    <a :href="commit.url" target="_blank" rel="noopener noreferrer">{{ commit.title }}</a>
                                    <p>{{ commit.author }}</p>
                                    <small>{{ $t("errorCommitChanged", { files: commit.files.join(", ") }) }}</small>
                                </li>
                            </ul>
                            <template v-else>
                                <p>{{ $t("errorCameWith", { release: shortRelease(suspects.release) }) }}</p>
                                <small v-if="suspects.commits">{{ $t("errorNoCommitInStack") }}</small>
                            </template>
                            <a :href="suspects.compareUrl || suspects.commitUrl" target="_blank" rel="noopener noreferrer">
                                {{ suspects.compareUrl ? $t("errorCompareRelease") : $t("errorReleaseCommit") }}
                            </a>
                        </section>

                        <section v-if="tags.length > 0" class="ui-issue__panel">
                            <h2>{{ $t("Tags") }}</h2>
                            <div v-for="tag in tags" :key="tag.key" class="ui-issue__tag">
                                <span class="ui-issue__tag-name">{{ tag.key }}</span>
                                <div v-for="entry in tag.values" :key="entry.value" class="ui-issue__bar">
                                    <i :style="{ width: `${share(entry, tag)}%` }" />
                                    <span :title="entry.value">{{ entry.value }}</span>
                                    <b>{{ share(entry, tag) }}%</b>
                                </div>
                            </div>
                            <small>{{ $t("errorTagsNote") }}</small>
                        </section>

                        <section v-if="feedback.length > 0" class="ui-issue__panel">
                            <h2>{{ $t("What users wrote") }}</h2>
                            <ul class="ui-issue__activity">
                                <li v-for="item in feedback" :key="item.id">
                                    <strong>{{ item.name || item.email || $t("Anonymous") }}</strong>
                                    <time :title="$root.datetime(item.time)">{{ ago(item.time) }}</time>
                                    <p>{{ item.message }}</p>
                                </li>
                            </ul>
                        </section>

                        <section v-if="merged.length > 0" class="ui-issue__panel">
                            <h2>{{ $t("Merged issues") }}</h2>
                            <ul class="ui-issue__activity">
                                <li v-for="item in merged" :key="item.id">
                                    <p>{{ item.title }}</p>
                                    <AppButton v-if="$root.canEdit" size="sm" variant="ghost" @click="split(item.id)">
                                        {{ $t("Split off") }}
                                    </AppButton>
                                </li>
                            </ul>
                            <small>{{ $t("errorSplitNote") }}</small>
                        </section>

                        <section class="ui-issue__panel">
                            <h2>{{ $t("Activity") }}</h2>
                            <form v-if="$root.canEdit" class="ui-issue__note" @submit.prevent="addNote">
                                <AppTextarea
                                    v-model="note"
                                    :placeholder="$t('Add a note')"
                                    :aria-label="$t('Add a note')"
                                />
                                <AppButton size="sm" variant="secondary" type="submit" :disabled="!note.trim()">
                                    {{ $t("Add note") }}
                                </AppButton>
                            </form>
                            <ul class="ui-issue__activity">
                                <li v-for="entry in activity" :key="entry.id">
                                    <strong>{{ activityLabel(entry.kind) }}</strong>
                                    <time :title="$root.datetime(entry.time)">{{ ago(entry.time) }}</time>
                                    <p v-if="activityText(entry)">{{ activityText(entry) }}</p>
                                </li>
                            </ul>
                        </section>
                    </aside>
                </div>

                <Confirm
                    ref="confirmDelete"
                    btn-style="btn-danger"
                    :yes-text="$t('Yes')"
                    :no-text="$t('No')"
                    @yes="remove"
                >
                    {{ $t("deleteErrorIssueMsg") }}
                </Confirm>
            </template>
        </div>
    </transition>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import Sparkline from "../components/errors/Sparkline.vue";
import StackTrace from "../components/errors/StackTrace.vue";
import errors from "../mixins/errors";
import { fixPrompt, githubIssueUrl, issueMarkdown } from "../util-error-report";

export default {
    components: { Confirm, Sparkline, StackTrace },
    mixins: [errors],
    data() {
        return {
            loading: true,
            issue: null,
            event: null,
            ids: {},
            daily: [],
            tags: [],
            activity: [],
            markers: [],
            merged: [],
            feedback: [],
            suspects: null,
            people: [],
            note: "",
        };
    },
    computed: {
        id() {
            return Number(this.$route.params.issueId);
        },
        priorityOptions() {
            return ["high", "medium", "low"].map((value) => ({ value, label: this.$t(`errorPriority_${value}`) }));
        },
        peopleOptions() {
            return [
                { value: "nobody", label: this.$t("Nobody") },
                ...this.people.map((person) => ({ value: person.id, label: person.name })),
            ];
        },
        ignoreChoices() {
            return [
                { label: this.$t("ignoreUntilEscalates"), until: { escalating: true } },
                { label: this.$t("ignoreForDay"), until: { hours: 24 } },
                { label: this.$t("ignoreForWeek"), until: { hours: 7 * 24 } },
                { label: this.$t("ignoreForEvents", { count: 100 }), until: { events: 100 } },
                { label: this.$t("ignoreForever") },
            ];
        },
        /** @returns {string} When an ignored or resolved issue will come back */
        condition() {
            const issue = this.issue;
            if (issue.ignoreUntil) {
                return this.$t("ignoredUntilTime", { time: this.$root.datetime(issue.ignoreUntil) });
            }
            if (issue.ignoreAtCount) {
                return this.$t("ignoredUntilCount", { count: Math.max(1, issue.ignoreAtCount - issue.count) });
            }
            if (issue.ignoreUntilEscalating) {
                return this.$t("ignoreUntilEscalates");
            }
            return issue.resolvedInNext ? this.$t("resolvedInNextRelease") : "";
        },
        statusLabel() {
            if (this.issue.regressed) {
                return this.$t("Regressed");
            }
            return this.$t(this.issue.status.charAt(0).toUpperCase() + this.issue.status.slice(1));
        },
        statusVariant() {
            return { unresolved: "pending", resolved: "up", ignored: "neutral" }[this.issue.status];
        },
        /** @returns {object[]} Newest cause first */
        exceptions() {
            return [...this.event.exceptions].reverse();
        },
        highlights() {
            const event = this.event;
            const browser = event.contexts.browser;
            const system = event.contexts.client_os ?? event.contexts.os ?? event.contexts.runtime;
            return [
                [this.$t("Environment"), event.environment],
                [this.$t("Release"), this.shortRelease(event.release)],
                ["URL", event.request?.url],
                [this.$t("Transaction"), event.transaction],
                [this.$t("User"), event.user?.email || event.user?.id || event.user?.username],
                [this.$t("Browser"), browser && `${browser.name ?? ""} ${browser.version ?? ""}`.trim()],
                [this.$t("System"), system && `${system.name ?? ""} ${system.version ?? ""}`.trim()],
                [this.$t("Device"), event.contexts.device?.type],
                [this.$t("Server"), event.serverName],
                ["SDK", event.sdk],
            ].filter(([, value]) => value);
        },
        crumbs() {
            const rows = this.event.breadcrumbs.map((crumb) => {
                const level = crumb.level;
                const time = typeof crumb.timestamp === "number" ? new Date(crumb.timestamp * 1000) : crumb.timestamp;
                return {
                    category: crumb.category || crumb.type || "log",
                    text: crumb.message || this.summarise(crumb.data) || "",
                    time: time ? this.$root.toDayjs(time).format("HH:mm:ss") : "",
                    tone: level === "error" || level === "fatal" ? "error" : level === "warning" ? "warning" : "info",
                    repeats: 1,
                };
            });
            // The same line many times in a row says nothing new and hides the rest
            return rows.reduce((kept, row) => {
                const last = kept.at(-1);
                if (last && last.category === row.category && last.text === row.text && last.tone === row.tone) {
                    kept[kept.length - 1] = { ...row, repeats: last.repeats + 1 };
                } else {
                    kept.push(row);
                }
                return kept;
            }, []);
        },
        groups() {
            const event = this.event;
            const contexts = Object.fromEntries(
                Object.entries(event.contexts).map(([name, value]) => [name, this.summarise(value)])
            );
            return [
                [this.$t("User"), event.user],
                [this.$t("Request"), event.request],
                [this.$t("Tags"), event.tags],
                [this.$t("Context"), contexts],
                [this.$t("Additional data"), event.extra],
            ]
                .map(([title, data]) => ({
                    title,
                    pairs: Object.entries(data ?? {}).filter(([, value]) => value !== "" && value !== null),
                }))
                .filter((group) => group.pairs.length > 0);
        },
    },
    watch: {
        id() {
            this.loading = true;
            this.load();
            this.loadSuspects();
        },
    },
    mounted() {
        this.callErrors("getErrorPeople").then((res) => (this.people = res.people));
        this.load();
        this.loadSuspects();
    },
    methods: {
        fixPrompt,
        issueMarkdown,

        /**
         * @param {?number} eventRowId Stored event to show, the newest when empty
         * @returns {void}
         */
        load(eventRowId = null) {
            this.callErrors("getErrorIssue", this.id, eventRowId)
                .then((res) => {
                    this.issue = res.issue;
                    this.event = res.event;
                    this.daily = res.daily;
                    this.tags = res.tags;
                    this.activity = res.activity;
                    this.markers = res.markers;
                    this.merged = res.merged;
                    this.feedback = res.feedback;
                    this.ids = {
                        first: res.firstId,
                        older: res.olderId,
                        newer: res.newerId,
                        latest: res.latestId,
                        current: eventRowId,
                    };
                })
                .catch(() => (this.issue = null))
                .finally(() => (this.loading = false));
        },
        /** @returns {void} */
        loadSuspects() {
            const { id } = this;
            this.suspects = null;
            // The server refuses this to people limited to brands
            if (!this.$root.access.brands) {
                this.$root.getSocket().emit("getErrorSuspects", id, (res) => {
                    if (res.ok && id === this.id) {
                        this.suspects = res;
                    }
                });
            }
        },
        setStatus(status, options = {}) {
            this.callErrors("updateErrorIssues", [this.id], status, options).then(() => this.load(this.ids.current));
        },
        setFields(fields) {
            this.callErrors("setErrorIssueFields", [this.id], fields).then(() => this.load(this.ids.current));
        },
        split(aliasId) {
            this.callErrors("splitErrorIssue", this.id, aliasId).then(() => this.load(this.ids.current));
        },
        openGithub() {
            window.open(githubIssueUrl(this.issue, window.location.href), "_blank", "noopener");
        },
        activityText(entry) {
            if (entry.kind === "priority") {
                return this.$t(`errorPriority_${entry.note}`);
            }
            if (entry.kind === "assigned") {
                return entry.note || this.$t("Nobody");
            }
            return ["note", "merged", "split", "autofix_pr", "autofix_none", "autofix_failed"].includes(entry.kind)
                ? entry.note
                : "";
        },
        addNote() {
            this.callErrors("addErrorNote", this.id, this.note).then(() => {
                this.note = "";
                this.load(this.ids.current);
            });
        },
        remove() {
            this.callErrors("updateErrorIssues", [this.id], "delete").then(() => this.$router.push("/errors"));
        },
        copy(text) {
            this.copyText(text).then(() => this.$root.toastSuccess(this.$t("Copied")));
        },
        activityLabel(kind) {
            return this.$t(`errorActivity_${kind}`);
        },
        share(entry, tag) {
            return Math.round((entry.count / tag.total) * 100);
        },
        shortRelease(release) {
            return /^[0-9a-f]{40}$/.test(release) ? release.slice(0, 8) : release;
        },
        text(value) {
            return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
        },
        summarise(value) {
            if (!value || typeof value !== "object") {
                return value;
            }
            return Object.entries(value)
                .filter(([key]) => key !== "type")
                .map(([key, item]) => `${key}: ${typeof item === "object" ? JSON.stringify(item) : item}`)
                .join(", ");
        },
    },
};
</script>

<style scoped>
.ui-issue__header {
    margin-bottom: var(--space-5);
}

.ui-issue__header nav {
    display: flex;
    gap: var(--space-2);
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-issue__header h1 {
    margin: var(--space-2) 0 0;
    font-size: 1.375rem;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.ui-issue__value {
    margin: 0.125rem 0 var(--space-3);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-issue__facts,
.ui-issue__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-issue__actions {
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border-subtle);
}

.ui-issue__culprit {
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    color: var(--text-tertiary);
}

.ui-issue__layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: var(--space-4);
}

.ui-issue__panel {
    margin-bottom: var(--space-4);
    padding: 1rem;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-issue__panel h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    font-weight: 600;
}

.ui-issue__panel h3 {
    margin: 0;
    font-size: var(--text-size-body);
    font-weight: 600;
}

.ui-issue__panel p {
    margin: 0;
}

.ui-issue__panel small {
    display: block;
    margin-bottom: var(--space-3);
    color: var(--text-tertiary);
}

.ui-issue__chart {
    height: 5rem;
}

.ui-issue__axis {
    display: flex;
    justify-content: space-between;
    margin-top: 0.25rem;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-issue__nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
    font-size: var(--text-size-body-sm);
}

.ui-issue__nav > span {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-right: auto;
    color: var(--text-secondary);
}

.ui-issue__nav strong {
    font-family: var(--font-mono);
    color: var(--text-primary);
}

.ui-issue__message {
    margin: 0.25rem 0 var(--space-3);
    font-family: var(--font-mono);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.ui-issue__pairs {
    display: grid;
    grid-template-columns: minmax(7rem, 11rem) minmax(0, 1fr);
    margin: 0;
    font-size: var(--text-size-body-sm);
}

.ui-issue__pairs--two {
    grid-template-columns: repeat(2, minmax(6rem, 8rem) minmax(0, 1fr));
}

.ui-issue__pairs dt,
.ui-issue__pairs dd {
    margin: 0;
    padding: 0.375rem 0.5rem 0.375rem 0;
    border-top: 1px solid var(--border-subtle);
    overflow-wrap: anywhere;
}

.ui-issue__pairs dt {
    font-weight: 400;
    color: var(--text-tertiary);
}

.ui-issue__pairs dd {
    font-family: var(--font-mono);
    white-space: pre-wrap;
}

.ui-issue__crumbs {
    max-height: 26rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-issue__crumbs li {
    margin-left: 0.25rem;
    padding: 0 0 var(--space-3) var(--space-4);
    border-left: 2px solid var(--border-default);
}

.ui-issue__crumbs li.ui-issue__crumb--error {
    border-left-color: var(--color-down);
}

.ui-issue__crumbs li.ui-issue__crumb--warning {
    border-left-color: var(--color-pending);
}

.ui-issue__crumbs div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
}

.ui-issue__crumbs time {
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
}

.ui-issue__crumbs p {
    font-family: var(--font-mono);
    color: var(--text-secondary);
    overflow-wrap: anywhere;
}

.ui-issue__owner {
    display: grid;
    gap: var(--space-3);
}

.ui-issue__counts {
    display: grid;
    grid-template-columns: 1fr 1fr;
}

.ui-issue__counts span {
    display: block;
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-issue__counts strong {
    font-size: 1.5rem;
    font-variant-numeric: tabular-nums;
}

.ui-issue__tag {
    margin-bottom: var(--space-3);
}

.ui-issue__tag-name {
    font-size: var(--text-size-caption);
    color: var(--text-tertiary);
}

.ui-issue__bar {
    position: relative;
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 0.125rem 0.375rem;
    font-size: var(--text-size-caption);
}

.ui-issue__bar i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 3px;
    background-color: color-mix(in srgb, var(--color-accent-500) 20%, transparent);
}

.ui-issue__bar span,
.ui-issue__bar b {
    position: relative;
}

.ui-issue__bar span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ui-issue__bar b {
    font-weight: 500;
}

.ui-issue__note {
    display: grid;
    justify-items: end;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
}

.ui-issue__note > :first-child {
    width: 100%;
}

.ui-issue__cause {
    font-size: var(--text-size-body-sm);
}

.ui-issue__cause a {
    color: var(--color-accent-400);
    text-decoration: underline;
    overflow-wrap: anywhere;
}

.ui-issue__activity {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-issue__activity li {
    padding: 0.375rem 0;
    border-top: 1px solid var(--border-subtle);
}

.ui-issue__activity time {
    margin-left: 0.5ch;
    color: var(--text-tertiary);
}

.ui-issue__activity p {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
}

@media (max-width: 1000px) {
    .ui-issue__layout {
        grid-template-columns: minmax(0, 1fr);
    }

    .ui-issue__pairs--two {
        grid-template-columns: minmax(6rem, 8rem) minmax(0, 1fr);
    }
}
</style>
