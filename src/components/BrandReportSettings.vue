<template>
    <Skeleton v-if="loading" height="16rem" />
    <EmptyState
        v-else-if="monitorIds.length === 0"
        icon="heartbeat"
        :title="$t('brandReportNoMonitors')"
        :description="$t('brandReportNoMonitorsText')"
    />
    <div v-else class="ui-brand-settings">
        <section v-if="saved">
            <p class="ui-brand-settings__state">{{ stateText }}</p>
            <div class="ui-brand-settings__actions">
                <AppButton variant="secondary" size="sm" :href="link" target="_blank">{{ $t("Open report") }}</AppButton>
                <AppButton variant="secondary" size="sm" @click="copy">{{ $t("Copy link") }}</AppButton>
                <AppButton variant="secondary" size="sm" @click="$refs.renew.show()">{{ $t("Replace link") }}</AppButton>
                <AppButton variant="danger" size="sm" @click="$refs.remove.show()">{{ $t("Delete") }}</AppButton>
            </div>
            <p class="ui-brand-settings__hint">{{ $t("brandReportLinkHint") }}</p>
        </section>

        <form @submit.prevent="save">
            <AppInput
                v-model="form.target"
                type="number"
                min="90"
                max="99.999"
                step="0.001"
                :label="$t('brandReportTarget')"
                :help="$t('brandReportBudget', { minutes: budget })"
                required
            />
            <AppInput
                v-model="form.warnPercent"
                type="number"
                min="1"
                max="100"
                step="1"
                :label="$t('brandReportWarn')"
                :help="$t('brandReportWarnHelp')"
                required
            />
            <AppTextarea v-model="form.emails" :label="$t('brandReportEmails')" :help="$t('brandReportEmailsHelp')" :rows="2" />
            <AppSwitch v-model="form.sendMonthly">{{ $t("brandReportMonthly") }}</AppSwitch>
            <p class="ui-brand-settings__hint">
                {{ $t("brandReportCovers", { monitors: monitorIds.length, projects: errorProjectIds.length }) }}
                <template v-if="outdated">{{ $t("brandReportOutdated") }}</template>
            </p>
            <AppButton variant="primary" type="submit" :loading="saving">{{ $t("Save") }}</AppButton>
        </form>

        <Confirm ref="renew" :yes-text="$t('Replace link')" :no-text="$t('Cancel')" @yes="renew">
            {{ $t("brandReportRenewConfirm") }}
        </Confirm>
        <Confirm ref="remove" btn-style="btn-danger" :yes-text="$t('Delete')" :no-text="$t('Cancel')" @yes="remove">
            {{ $t("brandReportDeleteConfirm") }}
        </Confirm>
    </div>
</template>

<script>
import errors from "../mixins/errors";
import Confirm from "./Confirm.vue";
import { shortDuration, uptimeText } from "../util-duration";

export default {
    components: { Confirm },
    mixins: [errors],
    props: {
        /** Brand name, which the client sees in the report */
        brand: {
            type: String,
            required: true,
        },
        /** Monitors of the brand now */
        monitorIds: {
            type: Array,
            required: true,
        },
        /** Error projects of the brand now */
        errorProjectIds: {
            type: Array,
            required: true,
        },
    },
    data() {
        return {
            loading: true,
            saving: false,
            saved: null,
            form: { target: 99.9, warnPercent: 70, emails: "", sendMonthly: false },
        };
    },
    computed: {
        link() {
            return `${this.errorBaseUrl.origin}/report/${this.saved.token}`;
        },
        budget() {
            return Math.round((30 * 24 * 60 * (100 - (Number(this.form.target) || 100))) / 100);
        },
        stateText() {
            const { promise } = this.saved;
            if (!promise) {
                return this.$t("brandReportNoData");
            }
            return this.$t(promise.met ? "brandReportState" : "brandReportStateMissed", {
                uptime: uptimeText(promise.uptime),
                left: shortDuration(Math.max(0, promise.leftMs)),
            });
        },
        /** @returns {boolean} The brand has other services than the saved report */
        outdated() {
            const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
            return (
                Boolean(this.saved) &&
                !(same(this.saved.monitorIds, this.monitorIds) && same(this.saved.errorProjectIds, this.errorProjectIds))
            );
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        async load() {
            try {
                const { reports } = await this.callErrors("getBrandReports");
                this.saved = reports.find((report) => report.brand === this.brand) ?? null;
                if (this.saved) {
                    const { target, warnPercent, emails, sendMonthly } = this.saved;
                    this.form = { target, warnPercent, sendMonthly, emails: emails.join("\n") };
                }
            } catch {
                // callErrors has told the user
            } finally {
                this.loading = false;
            }
        },
        async save() {
            this.saving = true;
            try {
                await this.callErrors("saveBrandReport", {
                    ...this.form,
                    brand: this.brand,
                    monitorIds: this.monitorIds,
                    errorProjectIds: this.errorProjectIds,
                    emails: this.form.emails.split(/[\s,;]+/).filter(Boolean),
                });
                await this.load();
                this.$root.toastSuccess(this.$t("Saved."));
            } catch {
                // callErrors has told the user
            } finally {
                this.saving = false;
            }
        },
        copy() {
            this.copyText(this.link)
                .then(() => this.$root.toastSuccess(this.$t("Copied to clipboard!")))
                .catch(() => {});
        },
        renew() {
            this.callErrors("renewBrandReportLink", this.saved.id)
                .then(({ token }) => (this.saved.token = token))
                .catch(() => {});
        },
        remove() {
            this.callErrors("deleteBrandReport", this.saved.id)
                .then(() => (this.saved = null))
                .catch(() => {});
        },
    },
};
</script>

<style scoped>
.ui-brand-settings {
    display: grid;
    gap: var(--space-5);
    max-width: 34rem;
}

.ui-brand-settings form {
    display: grid;
    justify-items: start;
    gap: var(--space-4);
}

.ui-brand-settings form > :deep(.ui-field) {
    width: 100%;
}

.ui-brand-settings__state {
    margin: 0 0 var(--space-3);
    font-weight: 500;
}

.ui-brand-settings__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
}

.ui-brand-settings__hint {
    margin: var(--space-2) 0 0;
    font-size: var(--text-size-body-sm);
    color: var(--text-secondary);
}
</style>
