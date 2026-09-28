<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsgatewayUrl"
            type="url"
            :label="$t('Server URL')"
            placeholder="http://localhost:8080"
            required
            :help="$t('smsgatewayUrlHelptext')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsgatewayApiKey"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsgatewayTo"
            type="text"
            :label="$t('smsgatewayTo')"
            placeholder="+15551234567, +15559876543"
            required
            :help="$t('smsgatewayToHelptext')"
        />
    </div>
    <i18n-t tag="div" keypath="Read more:" class="ui-notif__help">
        <a href="https://github.com/mattboston/sms-gateway" target="_blank">
            https://github.com/mattboston/sms-gateway
        </a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],};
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
