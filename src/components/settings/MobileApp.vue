<template>
    <div class="ui-mobileapp">
        <section v-if="$root.isAdmin" class="ui-mobileapp__section">
            <div class="ui-mobileapp__head">
                <div class="ui-mobileapp__head-text">
                    <h3 class="ui-mobileapp__title">{{ $t("mobileAppPushTitle") }}</h3>
                    <p class="ui-mobileapp__help">{{ $t("mobileAppPushHelp") }}</p>
                </div>
                <Skeleton v-if="loading" width="6rem" height="1.5rem" />
                <AppBadge v-else :variant="status.configured ? 'up' : 'pending'" :dot="true">
                    {{ status.configured ? $t("mobileAppConfigured") : $t("mobileAppNotConfigured") }}
                </AppBadge>
            </div>

            <AppCard>
                <dl v-if="status.configured" class="ui-mobileapp__facts">
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppProject") }}</dt>
                        <dd class="ui-mobileapp__mono">{{ status.projectId }}</dd>
                    </div>
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppServiceAccount") }}</dt>
                        <dd class="ui-mobileapp__mono">{{ status.clientEmail }}</dd>
                    </div>
                </dl>

                <AppTextarea
                    v-model="accountJson"
                    :label="$t('mobileAppKeyLabel')"
                    :help="$t('mobileAppKeyHelp')"
                    :rows="6"
                    class="ui-mobileapp__key"
                />

                <div class="ui-mobileapp__actions">
                    <AppButton
                        variant="primary"
                        :loading="saving"
                        :disabled="accountJson.trim() === ''"
                        @click="saveKey"
                    >
                        {{ status.configured ? $t("mobileAppReplaceKey") : $t("mobileAppSaveKey") }}
                    </AppButton>
                    <AppButton v-if="status.configured" variant="danger" @click="$refs.confirmRemoveKey.show()">
                        {{ $t("mobileAppRemoveKey") }}
                    </AppButton>
                </div>
            </AppCard>
        </section>

        <section v-if="$root.isAdmin" class="ui-mobileapp__section">
            <div class="ui-mobileapp__head">
                <div class="ui-mobileapp__head-text">
                    <h3 class="ui-mobileapp__title">{{ $t("mobileAppApnsTitle") }}</h3>
                    <p class="ui-mobileapp__help">{{ $t("mobileAppApnsHelp") }}</p>
                </div>
                <Skeleton v-if="loading" width="6rem" height="1.5rem" />
                <AppBadge v-else :variant="apns.configured ? 'up' : 'pending'" :dot="true">
                    {{ apns.configured ? $t("mobileAppConfigured") : $t("mobileAppNotConfigured") }}
                </AppBadge>
            </div>

            <AppCard>
                <dl v-if="apns.configured" class="ui-mobileapp__facts">
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppApnsKeyId") }}</dt>
                        <dd class="ui-mobileapp__mono">{{ apns.keyId }}</dd>
                    </div>
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppApnsTeamId") }}</dt>
                        <dd class="ui-mobileapp__mono">{{ apns.teamId }}</dd>
                    </div>
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppApnsBundleId") }}</dt>
                        <dd class="ui-mobileapp__mono">{{ apns.bundleId }}</dd>
                    </div>
                    <div class="ui-mobileapp__fact">
                        <dt>{{ $t("mobileAppApnsEnvironment") }}</dt>
                        <dd>{{ apns.production ? $t("mobileAppApnsProduction") : $t("mobileAppApnsSandbox") }}</dd>
                    </div>
                </dl>

                <div class="ui-mobileapp__apns-fields">
                    <AppInput v-model="apnsForm.keyId" :label="$t('mobileAppApnsKeyId')" type="text" />
                    <AppInput v-model="apnsForm.teamId" :label="$t('mobileAppApnsTeamId')" type="text" />
                    <div class="ui-mobileapp__wide">
                        <AppInput v-model="apnsForm.bundleId" :label="$t('mobileAppApnsBundleId')" type="text" />
                    </div>
                </div>

                <div class="ui-mobileapp__environment">
                    <span class="ui-mobileapp__label">{{ $t("mobileAppApnsEnvironment") }}</span>
                    <SegmentedControl
                        v-model="apnsForm.environment"
                        :label="$t('mobileAppApnsEnvironment')"
                        :options="[
                            { value: 'sandbox', label: $t('mobileAppApnsSandbox') },
                            { value: 'production', label: $t('mobileAppApnsProduction') },
                        ]"
                    />
                    <p class="ui-mobileapp__help">{{ $t("mobileAppApnsEnvironmentHelp") }}</p>
                </div>

                <AppTextarea
                    v-model="apnsForm.keyP8"
                    :label="$t('mobileAppApnsKeyLabel')"
                    :rows="5"
                    class="ui-mobileapp__key"
                />

                <div class="ui-mobileapp__actions">
                    <AppButton
                        variant="primary"
                        :loading="savingApns"
                        :disabled="!apnsFormReady"
                        @click="saveApns"
                    >
                        {{ apns.configured ? $t("mobileAppReplaceKey") : $t("mobileAppSaveKey") }}
                    </AppButton>
                    <AppButton v-if="apns.configured" variant="danger" @click="$refs.confirmRemoveApns.show()">
                        {{ $t("mobileAppRemoveKey") }}
                    </AppButton>
                </div>
            </AppCard>
        </section>

        <section class="ui-mobileapp__section">
            <div class="ui-mobileapp__head">
                <div class="ui-mobileapp__head-text">
                    <h3 class="ui-mobileapp__title">{{ $t("mobileAppPhonesTitle") }}</h3>
                    <p class="ui-mobileapp__help">{{ $t("mobileAppPhonesHelp") }}</p>
                </div>
            </div>

            <div v-if="loading" class="ui-mobileapp__skeletons">
                <Skeleton height="4.5rem" />
                <Skeleton height="4.5rem" />
            </div>

            <EmptyState
                v-else-if="devices.length === 0"
                icon="bell"
                :title="$t('mobileAppNoPhones')"
                :description="$t('mobileAppNoPhonesHelp')"
            />

            <ul v-else class="ui-mobileapp__devices">
                <li v-for="device in devices" :key="device.id">
                    <AppCard class="ui-mobileapp__device">
                        <div class="ui-mobileapp__device-main">
                            <div class="ui-mobileapp__device-name">
                                {{ device.device_name }}
                                <AppBadge>{{ device.platform === "ios" ? "iOS" : "Android" }}</AppBadge>
                                <AppBadge v-if="device.capabilities.criticalAlerts" variant="accent">
                                    {{ $t("mobileAppCriticalAllowed") }}
                                </AppBadge>
                            </div>
                            <div class="ui-mobileapp__device-meta">
                                <span v-if="device.app_version" class="ui-mobileapp__mono">v{{ device.app_version }}</span>
                                <span>
                                    {{ $t("mobileAppLastSeen") }}:
                                    <Datetime v-if="device.last_seen_at" :value="device.last_seen_at" />
                                    <template v-else>{{ $t("Never") }}</template>
                                </span>
                                <span>
                                    {{ $t("mobileAppLastPush") }}:
                                    <Datetime v-if="device.last_push_ok_at" :value="device.last_push_ok_at" />
                                    <template v-else>{{ $t("Never") }}</template>
                                </span>
                            </div>
                        </div>
                        <AppButton variant="secondary" size="sm" @click="askRemoveDevice(device.id)">
                            <template #icon>
                                <font-awesome-icon icon="trash" />
                            </template>
                            {{ $t("mobileAppRemovePhone") }}
                        </AppButton>
                    </AppCard>
                </li>
            </ul>
        </section>

        <Confirm
            ref="confirmRemoveKey"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="removeKey"
        >
            {{ $t("mobileAppRemoveKeyMsg") }}
        </Confirm>

        <Confirm
            ref="confirmRemoveApns"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="removeApns"
        >
            {{ $t("mobileAppApnsRemoveMsg") }}
        </Confirm>

        <Confirm
            ref="confirmRemoveDevice"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="removeDevice"
        >
            {{ $t("mobileAppRemovePhoneMsg") }}
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../Confirm.vue";
import Datetime from "../Datetime.vue";

export default {
    components: {
        Confirm,
        Datetime,
    },
    data() {
        return {
            loading: true,
            saving: false,
            status: { configured: false },
            apns: { configured: false },
            savingApns: false,
            apnsForm: { keyP8: "", keyId: "", teamId: "", bundleId: "", environment: "sandbox" },
            devices: [],
            accountJson: "",
            selectedDeviceId: null,
        };
    },
    computed: {
        apnsFormReady() {
            const form = this.apnsForm;
            return form.keyP8.trim() !== "" && form.keyId.trim() !== "" && form.teamId.trim() !== "" && form.bundleId.trim() !== "";
        },
    },
    mounted() {
        this.load();
    },
    methods: {
        /**
         * Load the push credential status and the registered phones
         * @returns {void}
         */
        load() {
            this.$root.getSocket().emit("getMobilePushStatus", (res) => {
                this.loading = false;
                if (res.ok) {
                    this.status = res.status;
                    this.apns = res.apns;
                    this.devices = res.devices;
                } else {
                    this.$root.toastError(res.msg || this.$t("mobileAppLoadError"));
                }
            });
        },

        /**
         * Save the pasted Firebase service account key. The server needs an admin and validates the JSON.
         * @returns {void}
         */
        saveKey() {
            this.saving = true;
            this.$root.getSocket().emit("saveMobilePushServiceAccount", this.accountJson, (res) => {
                this.saving = false;
                if (res.ok) {
                    this.status = res.status;
                    this.accountJson = "";
                    this.$root.toastSuccess(this.$t("Saved."));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Remove the saved Firebase key
         * @returns {void}
         */
        removeKey() {
            this.$root.getSocket().emit("clearMobilePushServiceAccount", (res) => {
                if (res.ok) {
                    this.status = res.status;
                    this.$root.toastSuccess(this.$t("successDeleted"));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Save the APNs key. The server needs an admin and validates the identifiers.
         * @returns {void}
         */
        saveApns() {
            this.savingApns = true;
            const form = this.apnsForm;
            const input = {
                keyP8: form.keyP8,
                keyId: form.keyId,
                teamId: form.teamId,
                bundleId: form.bundleId,
                production: form.environment === "production",
            };
            this.$root.getSocket().emit("saveMobileApnsConfig", input, (res) => {
                this.savingApns = false;
                if (res.ok) {
                    this.apns = res.apns;
                    this.apnsForm.keyP8 = "";
                    this.$root.toastSuccess(this.$t("Saved."));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Remove the saved APNs key
         * @returns {void}
         */
        removeApns() {
            this.$root.getSocket().emit("clearMobileApnsConfig", (res) => {
                if (res.ok) {
                    this.apns = res.apns;
                    this.$root.toastSuccess(this.$t("successDeleted"));
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Ask before removing a phone
         * @param {number} deviceId Device to remove
         * @returns {void}
         */
        askRemoveDevice(deviceId) {
            this.selectedDeviceId = deviceId;
            this.$refs.confirmRemoveDevice.show();
        },

        /**
         * Remove the selected phone and reload the list
         * @returns {void}
         */
        removeDevice() {
            this.$root.getSocket().emit("removeMobileDevice", this.selectedDeviceId, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("successDeleted"));
                    this.load();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>

<style scoped>
.ui-mobileapp {
    display: flex;
    flex-direction: column;
    gap: var(--space-6, 2rem);
}

.ui-mobileapp__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3, 0.75rem);
}

.ui-mobileapp__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3, 0.75rem);
    flex-wrap: wrap;
}

.ui-mobileapp__head-text {
    min-width: 0;
    max-width: 42rem;
}

.ui-mobileapp__title {
    margin: 0 0 0.25rem;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
}

.ui-mobileapp__help {
    margin: 0;
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-mobileapp__facts {
    display: grid;
    gap: var(--space-3, 0.75rem);
    margin: 0 0 var(--space-4, 1rem);
    padding-bottom: var(--space-4, 1rem);
    border-bottom: 1px solid var(--border-subtle);
}

.ui-mobileapp__fact {
    display: grid;
    grid-template-columns: minmax(0, 10rem) minmax(0, 1fr);
    gap: var(--space-3, 0.75rem);
    align-items: baseline;
}

.ui-mobileapp__fact dt {
    color: var(--text-secondary);
    font-size: 0.875rem;
    font-weight: 400;
}

.ui-mobileapp__fact dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.ui-mobileapp__mono {
    font-family: var(--font-mono);
    font-size: 0.8125rem;
}

.ui-mobileapp__apns-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-3, 0.75rem);
    margin-bottom: var(--space-4, 1rem);
}

.ui-mobileapp__wide {
    grid-column: 1 / -1;
}

.ui-mobileapp__environment {
    display: flex;
    flex-direction: column;
    gap: var(--space-2, 0.5rem);
    margin-bottom: var(--space-4, 1rem);
}

.ui-mobileapp__label {
    color: var(--text-secondary);
    font-size: 0.875rem;
}

.ui-mobileapp__actions {
    display: flex;
    gap: var(--space-2, 0.5rem);
    flex-wrap: wrap;
    margin-top: var(--space-4, 1rem);
}

.ui-mobileapp__skeletons,
.ui-mobileapp__devices {
    display: flex;
    flex-direction: column;
    gap: var(--space-2, 0.5rem);
    margin: 0;
    padding: 0;
    list-style: none;
}

.ui-mobileapp__device {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3, 0.75rem);
    flex-wrap: wrap;
}

.ui-mobileapp__device-main {
    min-width: 0;
    flex: 1 1 16rem;
}

.ui-mobileapp__device-name {
    display: flex;
    align-items: center;
    gap: var(--space-2, 0.5rem);
    flex-wrap: wrap;
    font-weight: 500;
    color: var(--text-primary);
    overflow-wrap: anywhere;
}

.ui-mobileapp__device-meta {
    display: flex;
    gap: 0.25rem var(--space-4, 1rem);
    flex-wrap: wrap;
    margin-top: 0.25rem;
    color: var(--text-secondary);
    font-size: 0.8125rem;
}

@media (max-width: 480px) {
    .ui-mobileapp__fact {
        grid-template-columns: 1fr;
        gap: 0.125rem;
    }
}
</style>
