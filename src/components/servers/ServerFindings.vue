<template>
    <div class="ui-findings">
        <div v-if="findings === null && !error" class="ui-findings__list">
            <Skeleton v-for="n in 3" :key="n" height="4rem" />
        </div>
        <p v-else-if="error" class="ui-findings__error" role="alert">
            {{ error }}
            <AppButton size="sm" variant="secondary" @click="load">{{ $t("Try again") }}</AppButton>
        </p>
        <template v-else>
            <EmptyState
                v-if="open.length === 0"
                icon="check"
                :title="$t('findingsNone')"
                :description="$t('findingsNoneText')"
            />
            <ul v-else class="ui-findings__list">
                <li v-for="finding in open" :key="finding.id" class="ui-findings__row">
                    <div class="ui-findings__text">
                        <div class="ui-findings__title">
                            <strong>{{ title(finding) }}</strong>
                            <AppBadge :variant="finding.severity === 'high' ? 'down' : 'pending'">
                                <font-awesome-icon
                                    :icon="finding.severity === 'high' ? 'exclamation-triangle' : 'info-circle'"
                                    aria-hidden="true"
                                />
                                {{ finding.severity === "high" ? $t("findingUrgent") : $t("findingSoon") }}
                            </AppBadge>
                        </div>
                        <p>{{ $t(`findingFix-${finding.kind}`) }}</p>
                        <small>{{ $t("findingSince", { time: $root.date(finding.firstSeen) }) }}</small>
                    </div>
                    <AppButton
                        v-if="$root.canEdit"
                        size="sm"
                        variant="secondary"
                        :loading="busy === finding.id"
                        @click="set(finding, 'accept')"
                    >
                        {{ $t("findingAccept") }}
                    </AppButton>
                </li>
            </ul>
            <details v-if="accepted.length > 0" class="ui-findings__accepted">
                <summary>{{ $t("findingsAccepted", { count: accepted.length }) }}</summary>
                <ul class="ui-findings__list">
                    <li v-for="finding in accepted" :key="finding.id" class="ui-findings__row">
                        <span class="ui-findings__text">{{ title(finding) }}</span>
                        <AppButton
                            v-if="$root.canEdit"
                            size="sm"
                            variant="ghost"
                            :loading="busy === finding.id"
                            @click="set(finding, 'reopen')"
                        >
                            {{ $t("Reopen") }}
                        </AppButton>
                    </li>
                </ul>
            </details>
        </template>
    </div>
</template>

<script>
import servers from "../../mixins/servers";

export default {
    mixins: [servers],
    props: {
        serverId: { type: Number, required: true },
    },
    data() {
        return { findings: null, error: "", busy: null };
    },
    computed: {
        open() {
            return this.findings.filter(({ state }) => state === "open");
        },
        accepted() {
            return this.findings.filter(({ state }) => state === "accepted");
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        async load() {
            this.error = "";
            try {
                this.findings = (await this.callServers("getServerFindings", this.serverId)).findings;
            } catch (e) {
                this.error = e.message;
            }
        },
        async set(finding, action) {
            this.busy = finding.id;
            try {
                await this.callServers("setServerFinding", this.serverId, finding.id, action);
                await this.load();
            } catch {
                // callServers told the user
            }
            this.busy = null;
        },
        title({ kind, subject, data }) {
            switch (kind) {
                case "updates":
                    return this.$t("findingUpdates", { security: data.security, all: data.all });
                case "port":
                    return data.service
                        ? this.$t("findingPortService", { port: subject, service: data.service })
                        : this.$t("findingPort", { port: subject });
                case "guessed":
                    return this.$t("findingGuessed", data);
                case "password":
                    return this.$t("findingPassword", { user: subject });
                case "attempts":
                    return this.$t("findingAttempts", { count: data.failed });
                case "support":
                    if (!data.end) {
                        return this.$t("findingSupportOver", { name: subject });
                    }
                    return this.$t(data.ended ? "findingSupportEnded" : "findingSupportEnds", {
                        name: subject,
                        date: this.$root.date(data.end),
                    });
                default:
                    return this.$t("findingReboot");
            }
        },
    },
};
</script>

<style scoped>
.ui-findings,
.ui-findings__list {
    display: grid;
    gap: var(--space-3);
}

.ui-findings__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-findings__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-panel);
    background-color: var(--surface-raised);
}

.ui-findings__text {
    flex: 1 1 18rem;
    min-width: 0;
}

.ui-findings__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.ui-findings__text p {
    max-width: 65ch;
    margin: var(--space-1) 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}

.ui-findings__text small {
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

.ui-findings__accepted summary {
    padding: var(--space-2) 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
    cursor: pointer;
}

.ui-findings__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}
</style>
