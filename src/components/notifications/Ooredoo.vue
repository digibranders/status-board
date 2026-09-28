<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ooredooUsername" type="text" :label="$t('Username')" required />
            <div class="ui-notif__hint">{{ $t("ooredooUsernameDescription") }}</div>
        </div>
        <div class="ui-notif__field">
            <label for="ooredoo-access-key" class="ui-notif__label">{{ $t("Access Key") }}</label>
            <HiddenInput
                id="ooredoo-access-key"
                v-model="notificationForm.notification.ooredooAccessKey"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <div class="ui-notif__hint">{{ $t("ooredooAccessKeyDescription") }}</div>
        </div>
        <div class="ui-notif__field">
            <label for="ooredoo-bearer-token" class="ui-notif__label">{{ $t("Bearer Token") }}</label>
            <HiddenInput
                id="ooredoo-bearer-token"
                v-model="notificationForm.notification.ooredooBearerToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <div class="ui-notif__hint">{{ $t("ooredooBearerTokenDescription") }}</div>
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.ooredooToNumber" type="text" :label="$t('Recipient Number')" required />
            <div class="ui-notif__hint">{{ $t("ooredooRecipientDescription") }}</div>
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.ooredooServerUrl"
                type="text"
                :label="$t('API URL')"
                placeholder="https://o-papi1-lb01.ooredoo.mv/bulk_sms/v2"
            />
            <div class="ui-notif__hint">{{ $t("Leave blank to use the default Ooredoo endpoint.") }}</div>
        </div>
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
</style>
