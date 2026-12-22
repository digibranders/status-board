<template>
    <div class="ui-general">
        <form class="ui-general__form" autocomplete="off" @submit.prevent="saveGeneral">
            <h3 class="ui-general__group-title">{{ $t("Display and time") }}</h3>
            <!-- Client side Timezone -->
            <div class="ui-general__field">
                <AppSelect
                    v-model="$root.userTimezone"
                    :label="$t('Display Timezone')"
                    :options="[
                        { value: 'auto', label: `${$t('Auto')}: ${guessTimezone}` },
                        ...timezoneList.map((timezone) => ({ value: timezone.value, label: timezone.name })),
                    ]"
                />
            </div>

            <!-- Server Timezone -->
            <div class="ui-general__field">
                <AppSelect
                    v-model="settings.serverTimezone"
                    :label="$t('Server Timezone')"
                    :options="[
                        { value: 'UTC', label: 'UTC' },
                        ...timezoneList.map((timezone) => ({ value: timezone.value, label: timezone.name })),
                    ]"
                />
            </div>

            <!-- Entry Page -->
            <div class="ui-general__field">
                <label class="ui-general__label">{{ $t("Entry Page") }}</label>

                <div class="ui-general__radio-group">
                    <label class="ui-general__radio">
                        <input
                            v-model="settings.entryPage"
                            type="radio"
                            name="entryPage"
                            value="dashboard"
                            required
                        />
                        {{ $t("Dashboard") }}
                    </label>

                    <label v-for="statusPage in $root.statusPageList" :key="statusPage.id" class="ui-general__radio">
                        <input
                            v-model="settings.entryPage"
                            type="radio"
                            name="entryPage"
                            :value="'statusPage-' + statusPage.slug"
                            required
                        />
                        {{ $t("Status Page") }} - {{ statusPage.title }}
                    </label>
                </div>
            </div>

            <!-- Search Engine -->
            <div class="ui-general__field">
                <label class="ui-general__label">
                    {{ $t("Search Engine Visibility") }}
                </label>

                <div class="ui-general__radio-group">
                    <label class="ui-general__radio">
                        <input
                            v-model="settings.searchEngineIndex"
                            type="radio"
                            name="searchEngineIndex"
                            :value="true"
                            required
                        />
                        {{ $t("Allow indexing") }}
                    </label>
                    <label class="ui-general__radio">
                        <input
                            v-model="settings.searchEngineIndex"
                            type="radio"
                            name="searchEngineIndex"
                            :value="false"
                            required
                        />
                        {{ $t("Discourage search engines from indexing site") }}
                    </label>
                </div>
            </div>

            <h3 class="ui-general__group-title">{{ $t("Server") }}</h3>
            <!-- Primary Base URL -->
            <div class="ui-general__field">
                <div class="ui-general__input-group">
                    <AppInput
                        v-model="settings.primaryBaseURL"
                        :label="$t('Primary Base URL')"
                        placeholder="https://"
                        pattern="https?://.+"
                        autocomplete="new-password"
                    />
                    <AppButton variant="secondary" type="button" @click="autoGetPrimaryBaseURL">
                        {{ $t("Auto Get") }}
                    </AppButton>
                </div>
            </div>

            <div class="ui-general__field">
                <AppSwitch
                    :model-value="settings.lookUpSoftwareSupport !== false"
                    @update:model-value="settings.lookUpSoftwareSupport = $event"
                >
                    {{ $t("lookUpSoftwareSupport") }}
                </AppSwitch>
                <div class="form-text">{{ $t("lookUpSoftwareSupportHelp") }}</div>
            </div>

            <!-- DNS Cache (nscd) -->
            <div v-if="$root.info.isContainer" class="ui-general__field">
                <label class="ui-general__label">
                    {{ $t("enableNSCD") }}
                </label>

                <div class="ui-general__radio-group">
                    <label class="ui-general__radio">
                        <input
                            v-model="settings.nscd"
                            type="radio"
                            name="nscd"
                            :value="true"
                            required
                        />
                        {{ $t("Enable") }}
                    </label>

                    <label class="ui-general__radio">
                        <input
                            v-model="settings.nscd"
                            type="radio"
                            name="nscd"
                            :value="false"
                            required
                        />
                        {{ $t("Disable") }}
                    </label>
                </div>
            </div>

            <!-- Chrome Executable -->
            <div class="ui-general__field">
                <div class="ui-general__input-group">
                    <AppInput
                        v-model="settings.chromeExecutable"
                        :label="$t('chromeExecutable')"
                        :placeholder="$t('chromeExecutableAutoDetect')"
                    />
                    <AppButton variant="secondary" type="button" @click="testChrome">
                        {{ $t("Test") }}
                    </AppButton>
                </div>
                <div class="ui-general__help">{{ $t("chromeExecutableDescription") }}</div>
            </div>

            <h3 class="ui-general__group-title">{{ $t("Integrations") }}</h3>
            <!-- Steam API Key -->
            <div class="ui-general__field">
                <label class="ui-general__label" for="steamAPIKey">
                    {{ $t("Steam API Key") }}
                </label>
                <HiddenInput id="steamAPIKey" v-model="settings.steamAPIKey" autocomplete="new-password" />
                <i18n-t tag="div" keypath="steamApiKeyDescriptionAt" class="ui-general__help">
                    <template #url>
                        <a href="https://steamcommunity.com/dev" target="_blank">https://steamcommunity.com/dev</a>
                    </template>
                </i18n-t>
            </div>

            <!-- Globalping API Token -->
            <div class="ui-general__field">
                <label class="ui-general__label" for="globalpingApiToken">
                    {{ $t("Globalping API Token") }}
                </label>
                <HiddenInput
                    id="globalpingApiToken"
                    v-model="settings.globalpingApiToken"
                    autocomplete="new-password"
                />
                <i18n-t keypath="globalpingApiTokenDescription" tag="div" class="ui-general__help">
                    <a href="https://dash.globalping.io" target="_blank">https://dash.globalping.io</a>
                </i18n-t>
            </div>

            <!-- Save Button -->
            <div>
                <AppButton variant="primary" type="submit">
                    {{ $t("Save") }}
                </AppButton>
            </div>
        </form>
    </div>
</template>

<script>
import HiddenInput from "../../components/HiddenInput.vue";
import dayjs from "dayjs";
import { timezoneList } from "../../util-frontend";

export default {
    components: {
        HiddenInput,
    },
    inject: [ "settingsPage" ],

    data() {
        return {
            timezoneList: timezoneList(),
        };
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
        guessTimezone() {
            return dayjs.tz.guess();
        },
    },

    methods: {
        /**
         * Save the settings
         * @returns {void}
         */
        saveGeneral() {
            localStorage.timezone = this.$root.userTimezone;
            this.saveSettings();
        },
        /**
         * Get the base URL of the application
         * @returns {void}
         */
        autoGetPrimaryBaseURL() {
            this.settings.primaryBaseURL = location.protocol + "//" + location.host;
        },
        /**
         * Test the chrome executable
         * @returns {void}
         */
        testChrome() {
            this.$root.getSocket().emit("testChrome", this.settings.chromeExecutable, (res) => {
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style scoped>
.ui-general__form {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.ui-general__field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.ui-general__group-title {
    margin: var(--space-5) 0 0;
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
}

.ui-general__group-title:first-child {
    margin-top: 0;
}

.ui-general__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-general__radio-group {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.ui-general__radio {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    cursor: pointer;
}

.ui-general__radio input[type="radio"] {
    width: 1.0625rem;
    height: 1.0625rem;
    accent-color: var(--color-accent-500);
    cursor: pointer;
}

.ui-general__input-group {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
}

.ui-general__input-group .ui-field {
    flex: 1;
}

.ui-general__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

.ui-general__help a {
    color: var(--color-accent-400);
}
</style>
