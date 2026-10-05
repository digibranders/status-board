<template>
    <div class="ui-apikeys">
        <div v-if="settings.disableAuth" class="ui-apikeys__disabled-msg">
            {{ $t("apiKeysDisabledMsg") }}
        </div>
        <div v-else>
            <div class="ui-apikeys__add-btn">
                <AppButton variant="primary" type="button" @click="$refs.apiKeyDialog.show()">
                    <template #icon>
                        <font-awesome-icon icon="plus" />
                    </template>
                    {{ $t("Add API Key") }}
                </AppButton>
            </div>

            <div>
                <span
                    v-if="Object.keys(keyList).length === 0"
                    class="ui-apikeys__empty"
                >
                    {{ $t("No API Keys") }}
                </span>

                <AppCard v-for="(item, index) in keyList" :key="index" class="ui-apikeys__item" :class="`ui-apikeys__item--${item.status}`">
                    <div class="ui-apikeys__row">
                        <div class="ui-apikeys__left">
                            <div class="ui-apikeys__circle"></div>
                            <div class="ui-apikeys__info">
                                <div class="ui-apikeys__title">{{ item.name }}</div>
                                <div class="ui-apikeys__status">
                                    {{ $t("apiKey-" + item.status) }}
                                </div>
                                <div class="ui-apikeys__date">{{ $t("createdAt", { date: item.createdDate }) }}</div>
                                <div class="ui-apikeys__date">
                                    {{ $t("Expires") }}:
                                    {{ item.expires || $t("Never") }}
                                </div>
                            </div>
                        </div>

                        <div class="ui-apikeys__buttons">
                            <AppButton v-if="item.active" variant="secondary" size="sm" @click="disableDialog(item.id)">
                                <template #icon>
                                    <font-awesome-icon icon="pause" />
                                </template>
                                {{ $t("Disable") }}
                            </AppButton>

                            <AppButton v-if="!item.active" variant="primary" size="sm" @click="enableKey(item.id)">
                                <template #icon>
                                    <font-awesome-icon icon="play" />
                                </template>
                                {{ $t("Enable") }}
                            </AppButton>

                            <AppButton variant="danger" size="sm" @click="deleteDialog(item.id)">
                                <template #icon>
                                    <font-awesome-icon icon="trash" />
                                </template>
                                {{ $t("Delete") }}
                            </AppButton>
                        </div>
                    </div>
                </AppCard>
            </div>
        </div>

        <div class="ui-apikeys__learn-more">
            <a href="https://github.com/digibranders/status-board/blob/master/docs/prometheus-api-keys.md" target="_blank">
                {{ $t("Learn More") }}
            </a>
        </div>

        <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="disableKey">
            {{ $t("disableAPIKeyMsg") }}
        </Confirm>

        <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteKey">
            {{ $t("deleteAPIKeyMsg") }}
        </Confirm>

        <APIKeyDialog ref="apiKeyDialog" />
    </div>
</template>

<script>
import APIKeyDialog from "../../components/APIKeyDialog.vue";
import Confirm from "../Confirm.vue";

export default {
    components: {
        APIKeyDialog,
        Confirm,
    },
    inject: [ "settingsPage" ],
    data() {
        return {
            selectedKeyID: null,
        };
    },
    computed: {
        keyList() {
            let result = Object.values(this.$root.apiKeyList);
            return result;
        },
        settings() {
            return this.settingsPage.settings;
        },
    },

    methods: {
        /**
         * Show dialog to confirm deletion
         * @param {number} keyID ID of monitor that is being deleted
         * @returns {void}
         */
        deleteDialog(keyID) {
            this.selectedKeyID = keyID;
            this.$refs.confirmDelete.show();
        },

        /**
         * Delete a key
         * @returns {void}
         */
        deleteKey() {
            this.$root.deleteAPIKey(this.selectedKeyID, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Show dialog to confirm pause
         * @param {number} keyID ID of key to pause
         * @returns {void}
         */
        disableDialog(keyID) {
            this.selectedKeyID = keyID;
            this.$refs.confirmPause.show();
        },

        /**
         * Pause API key
         * @returns {void}
         */
        disableKey() {
            this.$root.getSocket().emit("disableAPIKey", this.selectedKeyID, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Resume API key
         * @param {number} id Key to resume
         * @returns {void}
         */
        enableKey(id) {
            this.$root.getSocket().emit("enableAPIKey", id, (res) => {
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style scoped>
.ui-apikeys__disabled-msg {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 1.5rem 0;
    color: var(--text-secondary);
}

.ui-apikeys__add-btn {
    padding: 1.25rem 0;
}

.ui-apikeys__empty {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 1rem 0;
    color: var(--text-secondary);
}

.ui-apikeys__item {
    margin-bottom: 0.5rem;
}

.ui-apikeys__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
}

.ui-apikeys__left {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.ui-apikeys__circle {
    width: 1.5625rem;
    height: 1.5625rem;
    border-radius: 999px;
    flex-shrink: 0;
    background-color: var(--text-tertiary);
}

.ui-apikeys__item--active .ui-apikeys__circle {
    background-color: var(--color-up);
}

.ui-apikeys__item--inactive .ui-apikeys__circle {
    background-color: var(--color-down);
}

.ui-apikeys__item--expired .ui-apikeys__left {
    opacity: 0.4;
}

.ui-apikeys__item--expired .ui-apikeys__circle {
    background-color: var(--text-tertiary);
}

.ui-apikeys__title {
    font-weight: 700;
    font-size: 1.125rem;
    color: var(--text-primary);
}

.ui-apikeys__status {
    font-size: 0.8125rem;
    color: var(--text-secondary);
}

.ui-apikeys__date {
    margin-top: 0.3125rem;
    display: block;
    font-size: 0.8125rem;
    color: var(--text-tertiary);
    background-color: var(--surface-hover);
    border-radius: 20px;
    padding: 0 0.625rem;
    width: fit-content;
}

.ui-apikeys__buttons {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.ui-apikeys__learn-more {
    text-align: center;
    margin-top: 0.75rem;
    font-size: 0.8125rem;
}

@media (max-width: 767px) {
    .ui-apikeys__row {
        flex-direction: column;
        align-items: flex-start;
    }
}
</style>
