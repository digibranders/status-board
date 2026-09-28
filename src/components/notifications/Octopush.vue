<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.octopushVersion"
                :label="$t('Octopush API Version')"
                :options="[
                    { value: '2', label: $t('octopushEndpoint', { url: 'api.octopush.com' }) },
                    { value: '1', label: $t('legacyOctopushEndpoint', { url: 'www.octopush-dm.com' }) },
                ]"
            />
            <div class="ui-notif__hint">
                {{ $t("octopushLegacyHint") }}
            </div>
        </div>
        <div class="ui-notif__field">
            <label for="octopush-key" class="ui-notif__label">{{ $t("octopushAPIKey") }}</label>
            <HiddenInput
                id="octopush-key"
                v-model="notificationForm.notification.octopushAPIKey"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <AppInput v-model="notificationForm.notification.octopushLogin" type="text" :label="$t('octopushLogin')" required />
        </div>
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.octopushSMSType"
                :label="$t('SMS Type')"
                :options="[
                    { value: 'sms_premium', label: $t('octopushTypePremium') },
                    { value: 'sms_low_cost', label: $t('octopushTypeLowCost') },
                ]"
            />
            <i18n-t tag="div" keypath="Check octopush prices" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://octopush.com/tarifs-sms-international/" target="_blank">
                    https://octopush.com/tarifs-sms-international/
                </a>
            </i18n-t>
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.octopushPhoneNumber"
                type="text"
                :label="$t('octopushPhoneNumber')"
                required
            />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.octopushSenderName"
                type="text"
                minlength="3"
                maxlength="11"
                :label="$t('octopushSMSSender')"
            />
        </div>

        <i18n-t tag="p" keypath="More info on:" class="ui-notif__hint">
            <a class="ui-notif__link" href="https://octopush.com/api-sms-documentation/envoi-de-sms/" target="_blank">
                https://octopush.com/api-sms-documentation/envoi-de-sms/
            </a>
        </i18n-t>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
};
</script>

<style scoped>
.ui-notif {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-notif__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
