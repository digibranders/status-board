<template>
    <div class="ui-websites">
        <PageHeader :title="$t('addWebsites')">
            <template #breadcrumb>
                <router-link to="/dashboard">{{ $t("Overview") }}</router-link>
                <span aria-hidden="true">/</span>
                <span>{{ $t("addWebsites") }}</span>
            </template>
        </PageHeader>

        <template v-if="!result">
            <SegmentedControl
                v-if="!proposal"
                v-model="mode"
                class="ui-websites__mode"
                :label="$t('addWebsitesMode')"
                :options="[
                    { value: 'one', label: $t('addWebsitesOne') },
                    { value: 'many', label: $t('addWebsitesMany') },
                ]"
            />

            <form v-if="mode === 'one' && !proposal" @submit.prevent="look">
                <FormSection :title="$t('What to monitor')" :help="$t('siteDomainHelp')">
                    <div class="ui-websites__fields">
                        <AppInput v-model="domain" :label="$t('siteDomain')" placeholder="example.com" autocapitalize="off" required />
                        <AppCheckbox v-model="owned" required>{{ $t("siteOwned") }}</AppCheckbox>
                        <p v-if="error" class="ui-websites__error" role="alert">{{ error }}</p>
                        <div>
                            <AppButton type="submit" variant="primary" :loading="saving" :disabled="!owned || !domain.trim()">
                                {{ $t("siteLook") }}
                            </AppButton>
                        </div>
                    </div>
                </FormSection>
            </form>

            <form v-else-if="mode === 'one'" @submit.prevent="saveSite">
                <FormSection :title="$t('siteChecksTitle', { domain: proposal.domain })" :help="$t('siteChecksHelp')">
                    <ul class="ui-websites__checks">
                        <li v-for="check in proposal.checks" :key="check.url">
                            <AppCheckbox v-model="chosen[check.url]" :disabled="check.known">
                                <span class="ui-websites__address">{{ check.url }}</span>
                                <span class="ui-websites__note">{{ noteOf(check) }}</span>
                            </AppCheckbox>
                        </li>
                    </ul>
                    <p class="ui-websites__note">{{ $t("siteCertificate") }}</p>
                    <AppCheckbox v-if="canWatchDomain" v-model="domainExpiry">{{ $t("siteDomainExpiry") }}</AppCheckbox>
                </FormSection>
                <FormSection :title="$t('Options')">
                    <div class="ui-websites__fields">
                        <AppInput v-model="interval" type="number" min="20" step="1" :label="$t('bulkEditInterval')" required />
                        <AppSelect v-model="group" :label="$t('Group')" :options="siteGroups" />
                        <template v-if="$root.isAdmin">
                            <AppCheckbox v-model="wantsPage">{{ $t("siteStatusPage") }}</AppCheckbox>
                            <AppInput v-if="wantsPage" v-model="pageTitle" :label="$t('siteStatusPageName')" :help="`/status/${slug}`" required />
                        </template>
                        <p v-if="error" class="ui-websites__error" role="alert">{{ error }}</p>
                        <div class="ui-websites__actions">
                            <AppButton type="submit" variant="primary" :loading="saving" :disabled="chosenUrls.length === 0">
                                {{ $t("addWebsitesSave") }}
                            </AppButton>
                            <AppButton variant="ghost" :disabled="saving" @click="proposal = null">{{ $t("siteLookAgain") }}</AppButton>
                        </div>
                    </div>
                </FormSection>
            </form>

            <form v-else @submit.prevent="saveList">
                <FormSection :title="$t('What to monitor')" :help="$t('addWebsitesHelp')">
                    <div class="ui-websites__fields">
                        <AppTextarea
                            v-model="text"
                            :rows="8"
                            :label="$t('addWebsitesList')"
                            placeholder="example.com&#10;https://shop.example.com/health"
                            required
                        />
                        <p class="ui-websites__note" aria-live="polite">{{ $t("addWebsitesCount", { count: lines.length }) }}</p>
                        <AppInput v-model="interval" type="number" min="20" step="1" :label="$t('bulkEditInterval')" required />
                        <AppSelect v-model="group" :label="$t('Group')" :options="groups" />
                        <AppCheckbox v-model="owned" required>{{ $t("addWebsitesOwned") }}</AppCheckbox>
                        <p v-if="error" class="ui-websites__error" role="alert">{{ error }}</p>
                        <div>
                            <AppButton type="submit" variant="primary" :loading="saving" :disabled="!owned || lines.length === 0">
                                {{ $t("addWebsitesSave") }}
                            </AppButton>
                        </div>
                    </div>
                </FormSection>
            </form>
        </template>

        <AppCard v-else>
            <h2 class="ui-websites__title">{{ $t("addWebsitesDone", { count: result.added.length }) }}</h2>
            <ul v-if="result.skipped.length > 0">
                <li v-for="entry in result.skipped" :key="entry.address">{{ entry.address }}: {{ entry.reason }}</li>
            </ul>
            <p v-if="pageError" class="ui-websites__error" role="alert">{{ $t("siteStatusPageFailed", { reason: pageError }) }}</p>
            <div class="ui-websites__actions">
                <AppButton variant="primary" to="/dashboard">{{ $t("Overview") }}</AppButton>
                <!-- Status pages are their own app, so this needs a full page load -->
                <AppButton v-if="createdSlug" variant="secondary" :href="`/status/${createdSlug}?edit`">
                    {{ $t("siteOpenStatusPage") }}
                </AppButton>
            </div>
        </AppCard>
    </div>
</template>

<script>
const NONE = "none";
const NEW = "new";

export default {
    data() {
        return {
            mode: "one",
            text: "",
            domain: "",
            proposal: null,
            chosen: {},
            domainExpiry: false,
            wantsPage: false,
            pageTitle: "",
            pageError: "",
            createdSlug: "",
            interval: 60,
            group: NONE,
            owned: false,
            saving: false,
            error: "",
            result: null,
        };
    },
    computed: {
        lines() {
            return [...new Set(this.text.split(/[\s,]+/).filter(Boolean))];
        },
        groups() {
            const names = Object.values(this.$root.monitorList).filter((monitor) => monitor.type === "group");
            return [
                { value: NONE, label: this.$t("bulkEditNoGroup") },
                ...names.map(({ name }) => ({ value: `name:${name}`, label: name })),
            ];
        },
        siteGroups() {
            return [{ value: NEW, label: this.$t("siteNewGroup", { name: this.proposal.domain }) }, ...this.groups];
        },
        chosenUrls() {
            return this.proposal.checks.map(({ url }) => url).filter((url) => this.chosen[url]);
        },
        homeUrl() {
            return this.proposal.checks[0].url;
        },
        /** @returns {boolean} The home page carries this warning, so it must be among the checks */
        canWatchDomain() {
            return this.proposal.domainExpiry && this.chosen[this.homeUrl];
        },
        slug() {
            return this.pageTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        },
    },
    watch: {
        mode() {
            this.error = "";
            this.group = NONE;
        },
    },
    methods: {
        /**
         * @param {string} event Socket event
         * @param {...any} args Arguments of the event
         * @returns {Promise<object>} Answer
         * @throws {Error} When the server refuses
         */
        ask(event, ...args) {
            return new Promise((resolve, reject) => {
                this.$root.getSocket().emit(event, ...args, (res) => (res.ok ? resolve(res) : reject(new Error(res.msg))));
            });
        },
        /**
         * @param {() => Promise<void>} work What to do
         * @returns {Promise<void>}
         */
        async run(work) {
            this.saving = true;
            this.error = "";
            try {
                await work();
            } catch (e) {
                this.error = e.message;
            } finally {
                this.saving = false;
            }
        },
        look() {
            return this.run(async () => {
                const proposal = await this.ask("proposeWebsite", this.domain, this.owned);
                this.chosen = Object.fromEntries(proposal.checks.map((check) => [check.url, check.works && !check.known]));
                this.domainExpiry = proposal.domainExpiry;
                this.pageTitle = proposal.domain;
                this.group = NEW;
                this.proposal = proposal;
            });
        },
        saveList() {
            return this.run(async () => {
                this.result = await this.ask("addWebsites", this.lines, this.settings());
            });
        },
        saveSite() {
            return this.run(async () => {
                const result = await this.ask("addWebsites", this.chosenUrls, {
                    ...this.settings(),
                    domainExpiry: this.canWatchDomain && this.domainExpiry ? [this.homeUrl] : [],
                });
                if (this.wantsPage && result.ids.length > 0) {
                    await this.createPage(result.ids).catch((e) => (this.pageError = e.message));
                }
                this.result = result;
            });
        },
        /** @returns {object} Settings that every new monitor gets */
        settings() {
            const isNew = this.group === NEW;
            const chosen = this.group === NONE ? null : this.group.slice(5);
            return {
                interval: Number(this.interval),
                group: isNew ? this.proposal.domain : chosen,
                newGroup: isNew,
                owned: this.owned,
            };
        },
        /**
         * @param {number[]} ids Monitors to show on it
         * @returns {Promise<void>}
         */
        async createPage(ids) {
            const { slug } = this;
            await this.ask("addStatusPage", this.pageTitle, slug).catch((e) => {
                throw e.message.includes("UNIQUE") || e.message.includes("Duplicate")
                    ? new Error(this.$t("siteSlugTaken", { slug }))
                    : e;
            });
            this.createdSlug = slug;
            const { config } = await this.ask("getStatusPage", slug);
            const groups = [{ name: this.$t("Services"), monitorList: ids.map((id) => ({ id })) }];
            await this.ask("saveStatusPage", slug, config, config.icon, groups);
        },
        /**
         * @param {object} check Proposed check
         * @returns {string} What it is and what the site said, such as "API, answers 200 now"
         */
        noteOf(check) {
            const { kind, status, known } = check;
            const state = status ? this.$t("siteStatus", { status }) : this.$t("siteNoAnswer");
            const parts = [this.$t(`siteCheck_${kind}`)];
            if (known) {
                parts.push(this.$t("siteKnown"));
            } else if (kind !== "page") {
                parts.push(state);
            }
            return parts.join(", ");
        },
    },
};
</script>

<style scoped>
.ui-websites__mode {
    margin-bottom: var(--space-4);
}

.ui-websites__fields {
    display: grid;
    gap: var(--space-4);
}

.ui-websites__checks {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-websites__address,
.ui-websites__note {
    display: block;
    overflow-wrap: anywhere;
}

.ui-websites__note {
    margin: 0;
    font-size: var(--text-size-caption);
    color: var(--text-secondary);
}

p.ui-websites__note {
    margin: var(--space-3) 0;
}

.ui-websites__error {
    margin: 0;
    color: var(--color-down);
}

.ui-websites__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
}

.ui-websites__title {
    margin-bottom: var(--space-3);
    font-size: 1rem;
    font-weight: 600;
}
</style>
