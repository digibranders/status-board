<template>
    <div class="ui-websites">
        <PageHeader :title="$t('addWebsites')">
            <template #breadcrumb>
                <router-link to="/dashboard">{{ $t("Overview") }}</router-link>
                <span aria-hidden="true">/</span>
                <span>{{ $t("addWebsites") }}</span>
            </template>
        </PageHeader>
        <form v-if="!result" @submit.prevent="save">
            <FormSection :title="$t('What to monitor')" :help="$t('addWebsitesHelp')">
                <div class="ui-websites__fields">
                    <AppTextarea
                        v-model="text"
                        :rows="8"
                        :label="$t('addWebsitesList')"
                        placeholder="example.com&#10;https://shop.example.com/health"
                        required
                    />
                    <p class="ui-websites__count" aria-live="polite">{{ $t("addWebsitesCount", { count: lines.length }) }}</p>
                    <AppInput v-model="interval" type="number" min="20" step="1" :label="$t('bulkEditInterval')" required />
                    <AppSelect v-model="group" :label="$t('Group')" :options="groups" />
                    <AppCheckbox v-model="owned" required>{{ $t("addWebsitesOwned") }}</AppCheckbox>
                    <p v-if="error" role="alert">{{ error }}</p>
                    <div>
                        <AppButton type="submit" variant="primary" :loading="saving" :disabled="!owned || lines.length === 0">
                            {{ $t("addWebsitesSave") }}
                        </AppButton>
                    </div>
                </div>
            </FormSection>
        </form>
        <AppCard v-else>
            <h2 class="ui-websites__title">{{ $t("addWebsitesDone", { count: result.added.length }) }}</h2>
            <ul v-if="result.skipped.length > 0">
                <li v-for="entry in result.skipped" :key="entry.address">{{ entry.address }}: {{ entry.reason }}</li>
            </ul>
            <AppButton variant="primary" to="/dashboard">{{ $t("Overview") }}</AppButton>
        </AppCard>
    </div>
</template>

<script>
const NONE = "none";

export default {
    data() {
        return { text: "", interval: 60, group: NONE, owned: false, saving: false, error: "", result: null };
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
    },
    methods: {
        save() {
            this.saving = true;
            this.error = "";
            const settings = {
                interval: Number(this.interval),
                group: this.group === NONE ? null : this.group.slice(5),
                owned: this.owned,
            };
            this.$root.getSocket().emit("addWebsites", this.lines, settings, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.result = res;
                } else {
                    this.error = res.msg;
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-websites__fields {
    display: grid;
    gap: var(--space-4);
}

.ui-websites__count {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-websites__title {
    font-size: 1rem;
    font-weight: 600;
}
</style>
