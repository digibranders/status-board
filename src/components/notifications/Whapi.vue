<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.whapiApiUrl"
            :label="$t('API URL')"
            placeholder="https://gate.whapi.cloud/"
        />
    </div>

    <div class="ui-notif__field">
        <HiddenInput
            id="whapi-auth-token"
            v-model="notificationForm.notification.whapiAuthToken"
            :label="$t('Token')"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <i18n-t tag="div" keypath="wayToGetWhapiUrlAndToken" class="ui-notif__help">
            <a href="https://panel.whapi.cloud/dashboard" target="_blank">https://panel.whapi.cloud/dashboard</a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            id="whapi-recipient"
            v-model="notificationForm.notification.whapiRecipient"
            type="text"
            :label="$t('whapiRecipient')"
            pattern="^[\d-]{10,31}(@[\w\.]{1,})?$"
            required
        />
        <p class="ui-notif__help">
            {{
                $t("wayToWriteWhapiRecipient", [
                    "00117612345678",
                    "00117612345678@s.whatsapp.net",
                    "123456789012345678@g.us",
                ])
            }}
        </p>
    </div>

    <i18n-t tag="div" keypath="More info on:" class="ui-notif__field ui-notif__help">
        <a href="https://whapi.cloud/" target="_blank">https://whapi.cloud/</a>
    </i18n-t>
</template>
<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    components: {
        HiddenInput,
    },
    inject: [ "notificationForm" ],
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
