<template>
    <div class="ui-mon-history">
        <div class="ui-mon-history__field">
            <AppInput
                id="keepDataPeriodDays"
                v-model="settings.keepDataPeriodDays"
                type="number"
                :label="$t('clearDataOlderThan', [settings.keepDataPeriodDays]) + ' ' + $t('infiniteRetention')"
                required
                min="0"
                step="1"
                :error="settings.keepDataPeriodDays < 0 ? $t('dataRetentionTimeError') : ''"
            />
        </div>
        <div class="ui-mon-history__field">
            <AppButton variant="primary" type="button" @click="saveSettings()">
                {{ $t("Save") }}
            </AppButton>
        </div>
        <div class="ui-mon-history__field">
            <div v-if="$root.info.dbType === 'sqlite'" class="ui-mon-history__shrink">
                <AppButton variant="secondary" @click="shrinkDatabase">
                    {{ $t("Shrink Database") }} ({{ databaseSizeDisplay }})
                </AppButton>
                <i18n-t tag="div" keypath="shrinkDatabaseDescriptionSqlite" class="ui-mon-history__help">
                    <template #vacuum>
                        <code>VACUUM</code>
                    </template>
                    <template #auto_vacuum>
                        <code>AUTO_VACUUM</code>
                    </template>
                </i18n-t>
            </div>
            <AppButton id="clearAllStats-btn" variant="danger" @click="confirmClearStatistics">
                {{ $t("Clear all statistics") }}
            </AppButton>
        </div>
        <Confirm
            ref="confirmClearStatistics"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="clearStatistics"
        >
            {{ $t("confirmClearStatisticsMsg") }}
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../../components/Confirm.vue";
import { log } from "../../util.ts";

export default {
    inject: [ "settingsPage" ],
    components: {
        Confirm,
    },

    data() {
        return {
            databaseSize: 0,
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
        databaseSizeDisplay() {
            return Math.round((this.databaseSize / 1024 / 1024) * 10) / 10 + " MB";
        },
    },

    mounted() {
        this.loadDatabaseSize();
    },

    methods: {
        /**
         * Get the current size of the database
         * @returns {void}
         */
        loadDatabaseSize() {
            log.debug("monitorhistory", "load database size");
            this.$root.getSocket().emit("getDatabaseSize", (res) => {
                if (res.ok) {
                    this.databaseSize = res.size;
                    log.debug("monitorhistory", "database size: " + res.size);
                } else {
                    log.debug("monitorhistory", res);
                }
            });
        },

        /**
         * Request that the database is shrunk
         * @returns {void}
         */
        shrinkDatabase() {
            this.$root.getSocket().emit("shrinkDatabase", (res) => {
                if (res.ok) {
                    this.loadDatabaseSize();
                    this.$root.toastSuccess("Done");
                } else {
                    log.debug("monitorhistory", res);
                }
            });
        },

        /**
         * Show the dialog to confirm clearing stats
         * @returns {void}
         */
        confirmClearStatistics() {
            this.$refs.confirmClearStatistics.show();
        },

        /**
         * Send the request to clear stats
         * @returns {void}
         */
        clearStatistics() {
            this.$root.clearStatistics((res) => {
                if (res.ok) {
                    this.$router.go();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-mon-history__field {
    margin: 1.5rem 0;
    max-width: 26rem;
}

.ui-mon-history__shrink {
    margin-bottom: 1rem;
}

.ui-mon-history__help {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
    margin-top: 0.5rem;
}
</style>
