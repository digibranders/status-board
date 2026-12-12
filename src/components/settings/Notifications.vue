<template>
    <div class="ui-notif">
        <div class="ui-notif__section">
            <EmptyState
                v-if="$root.notificationList.length === 0"
                icon="bell"
                :title="$t('Not available, please setup.')"
                :description="$t('notificationDescription')"
            >
                <AppButton variant="primary" type="button" @click="$refs.notificationDialog.show()">
                    {{ $t("Setup Notification") }}
                </AppButton>
            </EmptyState>
            <template v-else>
                <p>
                    {{ $t("notificationDescription") }}
                </p>

                <AppCard class="ui-notif__list">
                    <div
                        v-for="(notification, index) in $root.notificationList"
                        :key="index"
                        class="ui-notif__list-row"
                    >
                        <span>{{ notification.name }}</span>
                        <a href="#" class="ui-notif__edit-link" @click.prevent="$refs.notificationDialog.show(notification.id)">{{ $t("Edit") }}</a>
                    </div>
                </AppCard>

                <AppButton variant="primary" type="button" @click="$refs.notificationDialog.show()">
                    {{ $t("Setup Notification") }}
                </AppButton>
            </template>
        </div>

        <div class="ui-notif__section ui-notif__section--bordered">
            <h5 class="ui-notif__subheading">{{ $t("monitorToastMessagesLabel") }}</h5>
            <p>{{ $t("monitorToastMessagesDescription") }}</p>

            <div class="ui-notif__field">
                <AppInput
                    v-model="toastErrorTimeoutSecs"
                    type="number"
                    :label="$t('toastErrorTimeout')"
                    min="-1"
                    step="1"
                />
            </div>

            <div class="ui-notif__field">
                <AppInput
                    v-model="toastSuccessTimeoutSecs"
                    type="number"
                    :label="$t('toastSuccessTimeout')"
                    min="-1"
                    step="1"
                />
            </div>
        </div>

        <div class="ui-notif__section ui-notif__section--bordered">
            <h5 class="ui-notif__subheading">{{ $t("settingsCertificateExpiry") }}</h5>
            <p>{{ $t("certificationExpiryDescription") }}</p>
            <p>{{ $t("notificationDescription") }}</p>
            <div class="ui-notif__exp-days">
                <div
                    v-for="day in settings.tlsExpiryNotifyDays"
                    :key="day"
                    class="ui-notif__exp-day-row"
                >
                    <span>{{ $t("days", day) }}</span>
                    <AppButton
                        type="button"
                        variant="danger"
                        size="sm"
                        icon-only
                        :aria-label="$t('Remove the expiry notification')"
                        @click="removeTlsExpiryNotifDay(day)"
                    >
                        <template #icon>
                            <font-awesome-icon icon="times" />
                        </template>
                    </AppButton>
                </div>
            </div>
            <div class="ui-notif__exp-input">
                <ActionInput
                    v-model="tlsExpiryNotifInput"
                    :type="'number'"
                    :placeholder="$t('days', 1)"
                    :icon="'plus'"
                    :action="() => addTlsExpiryNotifDay(tlsExpiryNotifInput)"
                    :action-aria-label="$t('Add a new expiry notification day')"
                />
            </div>
            <div>
                <AppButton variant="primary" type="button" @click="saveSettings()">
                    {{ $t("Save") }}
                </AppButton>
            </div>
        </div>

        <div class="ui-notif__section ui-notif__section--bordered">
            <h5 class="ui-notif__subheading">{{ $t("settingsDomainExpiry") }}</h5>
            <p>{{ $t("domainExpiryDescription") }}</p>
            <p>{{ $t("notificationDescription") }}</p>
            <div class="ui-notif__exp-days">
                <div
                    v-for="day in settings.domainExpiryNotifyDays"
                    :key="day"
                    class="ui-notif__exp-day-row"
                >
                    <span>{{ $t("days", day) }}</span>
                    <AppButton
                        type="button"
                        variant="danger"
                        size="sm"
                        icon-only
                        :aria-label="$t('Remove the expiry notification')"
                        @click="removeDomainExpiryNotifDay(day)"
                    >
                        <template #icon>
                            <font-awesome-icon icon="times" />
                        </template>
                    </AppButton>
                </div>
            </div>
            <div class="ui-notif__exp-input">
                <ActionInput
                    v-model="domainExpiryNotifInput"
                    :type="'number'"
                    :placeholder="$t('days', 1)"
                    :icon="'plus'"
                    :action="() => addDomainExpiryNotifDay(domainExpiryNotifInput)"
                    :action-aria-label="$t('Add a new expiry notification day')"
                />
            </div>
            <div>
                <AppButton variant="primary" type="button" @click="saveSettings()">
                    {{ $t("Save") }}
                </AppButton>
            </div>
        </div>

        <NotificationDialog ref="notificationDialog" />
    </div>
</template>

<script>
import NotificationDialog from "../../components/NotificationDialog.vue";
import ActionInput from "../ActionInput.vue";

export default {
    components: {
        NotificationDialog,
        ActionInput,
    },
    inject: [ "settingsPage" ],

    data() {
        return {
            toastSuccessTimeoutSecs: 20,
            toastErrorTimeoutSecs: 8,
            /**
             * Variable to store the input for new certificate expiry day.
             */
            tlsExpiryNotifInput: null,
            domainExpiryNotifInput: null,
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
    },

    watch: {
        // Parse, store and apply new timeout settings.
        toastSuccessTimeoutSecs(newTimeout) {
            const parsedTimeout = parseInt(newTimeout);
            if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                localStorage.toastSuccessTimeout = newTimeout > 0 ? newTimeout * 1000 : newTimeout;
            }
        },
        toastErrorTimeoutSecs(newTimeout) {
            const parsedTimeout = parseInt(newTimeout);
            if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                localStorage.toastErrorTimeout = newTimeout > 0 ? newTimeout * 1000 : newTimeout;
            }
        },
    },

    mounted() {
        this.loadToastTimeoutSettings();
    },

    methods: {
        /**
         * Remove a day from tls expiry notification days.
         * @param {number} day The day to remove.
         * @returns {void}
         */
        removeTlsExpiryNotifDay(day) {
            this.settings.tlsExpiryNotifyDays = this.settings.tlsExpiryNotifyDays.filter((d) => d !== day);
        },
        /**
         * Add a new tls expiry notification day.
         * Will verify:
         * - day is not null or empty string.
         * - day is a number.
         * - day is > 0.
         * - The day is not already in the list.
         * @param {number} day The day number to add.
         * @returns {void}
         */
        addTlsExpiryNotifDay(day) {
            if (day != null && day !== "") {
                const parsedDay = parseInt(day);
                if (parsedDay != null && !isNaN(parsedDay) && parsedDay > 0) {
                    if (!this.settings.tlsExpiryNotifyDays.includes(parsedDay)) {
                        this.settings.tlsExpiryNotifyDays.push(parseInt(day));
                        this.settings.tlsExpiryNotifyDays.sort((a, b) => a - b);
                        this.tlsExpiryNotifInput = null;
                    }
                }
            }
        },
        /**
         * Remove a day from domain expiry notification days.
         * @param {number} day The day to remove.
         * @returns {void}
         */
        removeDomainExpiryNotifDay(day) {
            this.settings.domainExpiryNotifyDays = this.settings.domainExpiryNotifyDays.filter((d) => d !== day);
        },
        /**
         * Add a new domain expiry notification day.
         * Will verify:
         * - day is not null or empty string.
         * - day is a number.
         * - day is > 0.
         * - The day is not already in the list.
         * @param {number} day The day number to add.
         * @returns {void}
         */
        addDomainExpiryNotifDay(day) {
            if (day != null && day !== "") {
                const parsedDay = parseInt(day);
                if (parsedDay != null && !isNaN(parsedDay) && parsedDay > 0) {
                    if (!this.settings.domainExpiryNotifyDays.includes(parsedDay)) {
                        this.settings.domainExpiryNotifyDays.push(parseInt(day));
                        this.settings.domainExpiryNotifyDays.sort((a, b) => a - b);
                        this.domainExpiryNotifInput = null;
                    }
                }
            }
        },

        /**
         * Loads toast timeout settings from storage to component data.
         * @returns {void}
         */
        loadToastTimeoutSettings() {
            const successTimeout = localStorage.toastSuccessTimeout;
            if (successTimeout !== undefined) {
                const parsedTimeout = parseInt(successTimeout);
                if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                    this.toastSuccessTimeoutSecs = parsedTimeout > 0 ? parsedTimeout / 1000 : parsedTimeout;
                }
            }

            const errorTimeout = localStorage.toastErrorTimeout;
            if (errorTimeout !== undefined) {
                const parsedTimeout = parseInt(errorTimeout);
                if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                    this.toastErrorTimeoutSecs = parsedTimeout > 0 ? parsedTimeout / 1000 : parsedTimeout;
                }
            }
        },
    },
};
</script>

<style scoped>
.ui-notif__section {
    margin: 1.5rem 0;
}

.ui-notif__section--bordered {
    padding-top: 1.5rem;
    border-top: 1px solid var(--border-subtle);
}

.ui-notif__subheading {
    font-size: var(--text-size-section);
    font-weight: 600;
    color: var(--text-primary);
    margin: 0 0 0.75rem;
}

.ui-notif__list {
    margin-bottom: 1rem;
}

.ui-notif__list :deep(.ui-card__body) {
    padding: 0;
}

.ui-notif__list-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1.25rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-notif__list-row:last-child {
    border-bottom: none;
}

.ui-notif__edit-link {
    color: var(--color-accent-400);
    text-decoration: none;
    font-size: 0.8125rem;
}

.ui-notif__edit-link:hover {
    text-decoration: underline;
}

.ui-notif__field {
    margin: 1rem 0;
    max-width: 20rem;
}

.ui-notif__exp-days {
    margin: 0.25rem 0 0.75rem;
    max-width: 28rem;
}

.ui-notif__exp-day-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 0;
    font-size: 0.875rem;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-notif__exp-day-row:last-child {
    border-bottom: none;
}

.ui-notif__exp-input {
    max-width: 28rem;
    margin-bottom: 1rem;
}
</style>
