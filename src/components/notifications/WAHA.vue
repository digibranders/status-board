<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.wahaApiUrl"
            type="url"
            :label="$t('API URL')"
            placeholder="http://localhost:3000/"
            :required="true"
            :help="$t('wayToGetWahaApiUrl')"
        />
    </div>

    <div class="ui-notif__field">
        <HiddenInput
            id="waha-api-key"
            v-model="notificationForm.notification.wahaApiKey"
            :label="$t('API Key')"
            :required="false"
            autocomplete="new-password"
        ></HiddenInput>
        <p class="ui-notif__help">{{ $t("wayToGetWahaApiKey") }}</p>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.wahaSession"
            :label="$t('wahaSession')"
            placeholder="default"
            :required="true"
            :help="$t('wayToGetWahaSession')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            id="waha-chat-id"
            v-model="notificationForm.notification.wahaChatId"
            type="text"
            :label="$t('wahaChatId')"
            pattern="^[\d-]{10,31}$"
            required
        />
        <p class="ui-notif__help">
            {{ $t("wayToWriteWahaChatId", ["00117612345678", "00117612345678@c.us", "123456789012345678@g.us"]) }}
        </p>
    </div>

    <i18n-t tag="div" keypath="More info on:" class="ui-notif__field ui-notif__help">
        <a href="https://waha.devlike.pro/" target="_blank">https://waha.devlike.pro/</a>
    </i18n-t>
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
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
