<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smspartnerApikey"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
        <i18n-t keypath="smspartnerApiurl" tag="div" class="ui-notif__help">
            <a href="https://my.smspartner.fr/dashboard/api" target="_blank">my.smspartner.fr/dashboard/api</a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smspartnerPhoneNumber"
            type="text"
            minlength="3"
            maxlength="20"
            pattern="^[\d+,]+$"
            :label="$t('smspartnerPhoneNumber')"
            required
        />
        <i18n-t keypath="smspartnerPhoneNumberHelptext" tag="div" class="ui-notif__help">
            <code>+336xxxxxxxx</code>
            <code>+496xxxxxxxx</code>
            <code>,</code>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smspartnerSenderName"
            type="text"
            minlength="3"
            maxlength="11"
            pattern="^[a-zA-Z0-9]*$"
            :label="$t('smspartnerSenderName')"
            required
            :help="$t('smspartnerSenderNameInfo')"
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
