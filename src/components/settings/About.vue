<template>
    <div class="ui-about">
        <div class="ui-about__logo">
            <img class="ui-about__icon" width="72" height="72" src="/icon.svg" alt="" />
            <div class="ui-about__name">{{ $t("Status Board") }}</div>
            <div>{{ $t("versionIs", { version: $root.info.version }) }}</div>
            <div class="ui-about__frontend-version">{{ $t("frontendVersionIs", { version: $root.frontendVersion }) }}</div>

            <div v-if="!$root.isFrontendBackendVersionMatched" class="ui-about__warning" role="alert">
                <font-awesome-icon icon="exclamation-triangle" />
                <span>{{ $t("Frontend Version do not match backend version!") }}</span>
            </div>

            <div class="ui-about__update-link">
                <a href="https://github.com/digibranders/status-board/releases" target="_blank" rel="noopener">
                    {{ $t("Check Update On GitHub") }}
                </a>
            </div>

            <div class="ui-about__checks">
                <AppCheckbox v-model="settings.checkUpdate" @update:model-value="saveSettings()">
                    {{ $t("Show update if available") }}
                </AppCheckbox>

                <AppCheckbox
                    v-model="settings.checkBeta"
                    :disabled="!settings.checkUpdate"
                    @update:model-value="saveSettings()"
                >
                    {{ $t("Also check beta release") }}
                </AppCheckbox>
            </div>
            <div class="ui-about__license">
                <p>
                    {{ $t("Font Twemoji by Twitter licensed under") }}
                    <a href="https://creativecommons.org/licenses/by/4.0/">CC-BY 4.0</a>
                </p>
            </div>
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "settingsPage" ],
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

    watch: {},
};
</script>

<style scoped>
.ui-about {
    display: flex;
    justify-content: center;
    align-items: center;
}

.ui-about__logo {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    margin: 1.5rem 1rem;
}

.ui-about__icon {
    margin: 0.75rem 0;
}

.ui-about__name {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text-primary);
}

.ui-about__frontend-version {
    font-size: 0.9em;
    color: var(--text-tertiary);
}

.ui-about__warning {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 1.5rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius-control);
    background-color: color-mix(in srgb, var(--color-pending) 16%, transparent);
    color: var(--color-pending);
    font-size: 0.875rem;
}

.ui-about__update-link {
    margin: 1rem 0;
    font-size: 0.8em;
}

.ui-about__checks {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 0.25rem;
}

.ui-about__license {
    margin-top: 3rem;
    text-align: center;
    color: var(--text-secondary);
}
</style>
