<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.goAlertBaseURL"
            type="text"
            :label="$t('Base URL')"
            required
        />
        <i18n-t tag="div" keypath="goAlertInfo" class="ui-notif__help">
            <a href="https://goalert.me" target="_blank">https://goalert.me</a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.goAlertToken"
            type="password"
            :label="$t('Token')"
            autocomplete="new-password"
            required
            :help="$t('goAlertIntegrationKeyInfo')"
        />
    </div>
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
