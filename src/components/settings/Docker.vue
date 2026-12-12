<template>
    <div class="ui-docker">
        <EmptyState
            v-if="$root.dockerHostList.length === 0"
            icon="cog"
            :title="$t('Not available, please setup.')"
        >
            <AppButton variant="primary" type="button" @click="$refs.dockerHostDialog.show()">
                {{ $t("Setup Docker Host") }}
            </AppButton>
        </EmptyState>

        <template v-else>
            <AppCard class="ui-docker__list">
                <div v-for="(dockerHost, index) in $root.dockerHostList" :key="index" class="ui-docker__row">
                    <span>{{ dockerHost.name }}</span>
                    <a href="#" class="ui-docker__edit-link" @click.prevent="$refs.dockerHostDialog.show(dockerHost.id)">{{ $t("Edit") }}</a>
                </div>
            </AppCard>

            <AppButton variant="primary" type="button" @click="$refs.dockerHostDialog.show()">
                {{ $t("Setup Docker Host") }}
            </AppButton>
        </template>

        <DockerHostDialog ref="dockerHostDialog" />
    </div>
</template>

<script>
import DockerHostDialog from "../../components/DockerHostDialog.vue";

export default {
    components: {
        DockerHostDialog,
    },
    inject: [ "settingsPage" ],

    data() {
        return {};
    },

    computed: {
        settings() {
            return this.settingsPage.settings;
        },
        saveSettings() {
            return this.settingsPage.saveSettings;
        },
        settingsLoaded() {
            return this.settingsPage.settingsLoaded;
        },
    },
};
</script>

<style scoped>
.ui-docker__list {
    margin: 1rem 0;
}

.ui-docker__list :deep(.ui-card__body) {
    padding: 0;
}

.ui-docker__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1.25rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-docker__row:last-child {
    border-bottom: none;
}

.ui-docker__edit-link {
    color: var(--color-accent-400);
    text-decoration: none;
    font-size: 0.8125rem;
}

.ui-docker__edit-link:hover {
    text-decoration: underline;
}
</style>
