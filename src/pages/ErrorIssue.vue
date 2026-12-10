<template>
    <transition name="slide-fade" appear>
        <div>
            <Skeleton v-if="loading" height="12rem" />

            <EmptyState v-else-if="!issue" icon="search" :title="$t('Issue not found')">
                <router-link to="/errors">
                    <AppButton variant="secondary">{{ $t("Back to errors") }}</AppButton>
                </router-link>
            </EmptyState>

            <template v-else>
                <PageHeader :title="issue.title">
                    <template #breadcrumb>
                        <router-link to="/errors">{{ $t("Errors") }}</router-link>
                        <span>/</span>
                        <span>{{ issue.projectName }}</span>
                    </template>
                    <template #meta>
                        <span class="ui-issue__culprit">{{ issue.culprit }}</span>
                    </template>
                    <template #actions>
                        <AppButton v-if="issue.status !== 'resolved'" variant="primary" @click="setStatus('resolved')">
                            {{ $t("Resolve") }}
                        </AppButton>
                        <AppButton
                            v-if="issue.status !== 'unresolved'"
                            variant="secondary"
                            @click="setStatus('unresolved')"
                        >
                            {{ $t("Reopen") }}
                        </AppButton>
                        <AppButton v-if="issue.status !== 'ignored'" variant="secondary" @click="setStatus('ignored')">
                            {{ $t("Ignore") }}
                        </AppButton>
                        <AppButton variant="danger" @click="$refs.confirmDelete.show()">{{ $t("Delete") }}</AppButton>
                    </template>
                </PageHeader>

                <div class="ui-issue__tiles">
                    <StatTile :label="$t('Events')" :value="issue.count" />
                    <StatTile :label="$t('Users affected')" :value="issue.users" />
                    <StatTile
                        :label="$t('First seen')"
                        :value="ago(issue.firstSeen)"
                        :hint="issue.firstRelease ? shortRelease(issue.firstRelease) : ''"
                    />
                    <StatTile
                        :label="$t('Last seen')"
                        :value="ago(issue.lastSeen)"
                        :hint="issue.lastRelease ? shortRelease(issue.lastRelease) : ''"
                    />
                </div>

                <EmptyState v-if="!event" icon="info-circle" :title="$t('errorEventsExpired')" />

                <template v-else>
                    <div class="ui-issue__pager">
                        <span :title="$root.datetime(event.receivedAt)">{{ $root.datetime(event.receivedAt) }}</span>
                        <AppButton size="sm" variant="secondary" :disabled="!olderId" @click="load(olderId)">
                            {{ $t("Older") }}
                        </AppButton>
                        <AppButton size="sm" variant="secondary" :disabled="!newerId" @click="load(newerId)">
                            {{ $t("Newer") }}
                        </AppButton>
                    </div>

                    <AppCard v-for="(exception, index) in exceptions" :key="index" class="ui-issue__section">
                        <template #header>
                            {{ exception.type }}
                            <AppBadge v-if="!exception.handled" variant="down">{{ $t("Unhandled") }}</AppBadge>
                        </template>
                        <pre class="ui-issue__message">{{ exception.value }}</pre>
                        <details
                            v-for="(frame, n) in exception.frames"
                            :key="n"
                            class="ui-issue__frame"
                            :open="frame.open"
                        >
                            <summary :class="{ 'ui-issue__frame--vendor': frame.in_app === false }">
                                <span class="ui-issue__function">{{ frame.function || "?" }}</span>
                                <span>{{ frame.filename || frame.module || frame.abs_path }}</span>
                                <span v-if="frame.lineno">:{{ frame.lineno }}</span>
                            </summary>
                            <ol
                                v-if="frame.context_line !== undefined"
                                class="ui-issue__code"
                                :start="frame.lineno - (frame.pre_context?.length ?? 0)"
                            >
                                <li v-for="(line, i) in frame.pre_context" :key="`pre${i}`">{{ line }}</li>
                                <li class="ui-issue__code-hit">{{ frame.context_line }}</li>
                                <li v-for="(line, i) in frame.post_context" :key="`post${i}`">{{ line }}</li>
                            </ol>
                            <dl v-if="frame.vars" class="ui-issue__pairs">
                                <template v-for="(value, name) in frame.vars" :key="name">
                                    <dt>{{ name }}</dt>
                                    <dd>{{ text(value) }}</dd>
                                </template>
                            </dl>
                        </details>
                    </AppCard>

                    <AppCard v-if="exceptions.length === 0" class="ui-issue__section">
                        <template #header>{{ $t("Message") }}</template>
                        <pre class="ui-issue__message">{{ event.message }}</pre>
                    </AppCard>

                    <AppCard v-if="event.breadcrumbs.length" class="ui-issue__section">
                        <template #header>{{ $t("Breadcrumbs") }}</template>
                        <ul class="ui-issue__crumbs">
                            <li v-for="(crumb, n) in event.breadcrumbs" :key="n">
                                <span class="ui-issue__crumb-kind">{{ crumb.category || crumb.type || "log" }}</span>
                                <span>{{ crumbText(crumb) }}</span>
                            </li>
                        </ul>
                    </AppCard>

                    <AppCard v-for="section in sections" :key="section.title" class="ui-issue__section">
                        <template #header>{{ section.title }}</template>
                        <dl class="ui-issue__pairs">
                            <template v-for="[name, value] in section.pairs" :key="name">
                                <dt>{{ name }}</dt>
                                <dd>{{ text(value) }}</dd>
                            </template>
                        </dl>
                    </AppCard>
                </template>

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
import errors from "../mixins/errors";

export default {
    components: { Confirm },
    mixins: [errors],
    data() {
        return {
            loading: true,
            issue: null,
            event: null,
            olderId: null,
            newerId: null,
        };
    },
    computed: {
        id() {
            return Number(this.$route.params.issueId);
        },

        /**
         * Newest cause first, each with its throwing frame first and the first frame of our own code opened.
         * @returns {object[]} Exceptions to show
         */
        exceptions() {
            return [...this.event.exceptions].reverse().map((exception) => {
                const frames = [...exception.frames].reverse();
                const own = frames.findIndex((frame) => frame.in_app !== false);
                const open = own === -1 ? 0 : own;
                return {
                    ...exception,
                    frames: frames.map((frame, n) => ({ ...frame, open: n === open })),
                };
            });
        },

        sections() {
            const event = this.event;
            const details = {
                [this.$t("Environment")]: event.environment,
                [this.$t("Release")]: event.release,
                [this.$t("Server")]: event.serverName,
                SDK: event.sdk,
            };
            const contexts = Object.fromEntries(
                Object.entries(event.contexts).map(([name, value]) => [name, this.summarise(value)])
            );
            return [
                [this.$t("Details"), details],
                [this.$t("Tags"), event.tags],
                [this.$t("User"), event.user],
                [this.$t("Request"), event.request],
                [this.$t("Context"), contexts],
                [this.$t("Additional data"), event.extra],
            ]
                .map(([title, data]) => ({
                    title,
                    pairs: Object.entries(data ?? {}).filter(([, value]) => value !== "" && value !== null),
                }))
                .filter((section) => section.pairs.length > 0);
        },
    },
    watch: {
        id() {
            this.load();
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        /**
         * @param {?number} eventRowId Stored event to show, the newest when empty
         * @returns {void}
         */
        load(eventRowId = null) {
            this.callErrors("getErrorIssue", this.id, eventRowId)
                .then((res) => {
                    this.issue = res.issue;
                    this.event = res.event;
                    this.olderId = res.olderId;
                    this.newerId = res.newerId;
                })
                .catch(() => (this.issue = null))
                .finally(() => (this.loading = false));
        },
        setStatus(status) {
            this.callErrors("setErrorIssueStatus", this.id, status).then(() => {
                this.issue = { ...this.issue, status, regressed: false };
            });
        },
        remove() {
            this.callErrors("deleteErrorIssue", this.id).then(() => this.$router.push("/errors"));
        },
        ago(time) {
            return this.$root.toDayjs(time).fromNow();
        },
        shortRelease(release) {
            return /^[0-9a-f]{40}$/.test(release) ? release.slice(0, 8) : release;
        },
        text(value) {
            return typeof value === "object" ? JSON.stringify(value) : String(value);
        },
        summarise(value) {
            if (!value || typeof value !== "object") {
                return value;
            }
            return Object.entries(value)
                .filter(([key]) => key !== "type")
                .map(([key, item]) => `${key}: ${this.text(item)}`)
                .join(", ");
        },
        crumbText(crumb) {
            return crumb.message || this.summarise(crumb.data) || "";
        },
    },
};
</script>

<style scoped>
.ui-issue__culprit,
.ui-issue__message,
.ui-issue__frame,
.ui-issue__crumbs,
.ui-issue__pairs dd {
    font-family: var(--font-mono);
}

.ui-issue__tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.ui-issue__pager {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-issue__pager span {
    margin-right: auto;
}

.ui-issue__section {
    margin-bottom: var(--space-4);
}

.ui-issue__message {
    margin: 0 0 var(--space-3);
    font-size: var(--text-size-body-sm);
    color: var(--text-primary);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.ui-issue__frame {
    border-top: 1px solid var(--border-subtle);
    font-size: var(--text-size-body-sm);
}

.ui-issue__frame summary {
    padding: 0.5rem 0;
    cursor: pointer;
    overflow-wrap: anywhere;
    color: var(--text-primary);
}

.ui-issue__frame summary.ui-issue__frame--vendor {
    color: var(--text-tertiary);
}

.ui-issue__function {
    margin-right: var(--space-3);
    font-weight: 600;
}

.ui-issue__code {
    margin: 0 0 var(--space-3);
    padding: 0.5rem 0 0.5rem 4rem;
    overflow-x: auto;
    border-radius: var(--radius-control);
    background-color: var(--surface-base);
    color: var(--text-secondary);
    white-space: pre;
}

.ui-issue__code-hit {
    background-color: color-mix(in srgb, var(--color-down) 16%, transparent);
    color: var(--text-primary);
}

.ui-issue__crumbs {
    max-height: 24rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    font-size: var(--text-size-body-sm);
}

.ui-issue__crumbs li {
    display: flex;
    gap: var(--space-3);
    padding: 0.25rem 0;
    overflow-wrap: anywhere;
}

.ui-issue__crumb-kind {
    flex: 0 0 7rem;
    color: var(--text-tertiary);
}

.ui-issue__pairs {
    display: grid;
    grid-template-columns: minmax(7rem, 12rem) 1fr;
    gap: var(--space-2) var(--space-3);
    margin: 0;
    font-size: var(--text-size-body-sm);
}

.ui-issue__pairs dt {
    font-weight: 400;
    color: var(--text-tertiary);
    overflow-wrap: anywhere;
}

.ui-issue__pairs dd {
    margin: 0;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}
</style>
