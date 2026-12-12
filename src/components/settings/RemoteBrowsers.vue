<template>
    <div class="ui-remote-browsers">
        <div class="ui-remote-browsers__section">
            <EmptyState
                v-if="$root.remoteBrowserList.length === 0"
                icon="desktop"
                :title="$t('Not available, please setup.')"
            >
                <AppButton variant="primary" type="button" @click="$refs.remoteBrowserDialog.show()">
                    <template #icon>
                        <font-awesome-icon icon="plus" />
                    </template>
                    {{ $t("Add Remote Browser") }}
                </AppButton>
            </EmptyState>

            <template v-else>
                <AppCard class="ui-remote-browsers__list">
                    <div v-for="(remoteBrowser, index) in $root.remoteBrowserList" :key="index" class="ui-remote-browsers__row">
                        <span>{{ remoteBrowser.name }}</span>
                        <a href="#" class="ui-remote-browsers__edit-link" @click.prevent="$refs.remoteBrowserDialog.show(remoteBrowser.id)">{{ $t("Edit") }}</a>
                    </div>
                </AppCard>

                <AppButton variant="primary" type="button" @click="$refs.remoteBrowserDialog.show()">
                    <template #icon>
                        <font-awesome-icon icon="plus" />
                    </template>
                    {{ $t("Add Remote Browser") }}
                </AppButton>
            </template>
        </div>

        <div class="ui-remote-browsers__section ui-remote-browsers__section--bordered">
            <h5 class="ui-remote-browsers__subheading">{{ $t("What is a Remote Browser?") }}</h5>
            <p>
                {{ $t("remoteBrowsersDescription") }}
                <a href="https://hub.docker.com/r/browserless/chrome">{{ $t("self-hosted container") }}</a>
            </p>
        </div>

        <RemoteBrowserDialog ref="remoteBrowserDialog" />
    </div>
</template>

<script>
import RemoteBrowserDialog from "../../components/RemoteBrowserDialog.vue";

export default {
    components: {
        RemoteBrowserDialog,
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
.ui-remote-browsers__section {
    margin: 1.5rem 0;
}

.ui-remote-browsers__section--bordered {
    padding-top: 1.5rem;
    border-top: 1px solid var(--border-subtle);
}

.ui-remote-browsers__subheading {
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 0.75rem;
}

.ui-remote-browsers__list {
    margin-bottom: 1rem;
}

.ui-remote-browsers__list :deep(.ui-card__body) {
    padding: 0;
}

.ui-remote-browsers__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1.25rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-remote-browsers__row:last-child {
    border-bottom: none;
}

.ui-remote-browsers__edit-link {
    color: var(--color-accent-400);
    text-decoration: none;
    font-size: 0.8125rem;
}

.ui-remote-browsers__edit-link:hover {
    text-decoration: underline;
}
</style>
