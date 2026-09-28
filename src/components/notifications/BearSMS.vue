<template>
    <div class="ui-notif__field">
        <i18n-t tag="div" class="ui-notif__help" keypath="wayToGetBearSMSToken">
            <a href="https://app.bearsms.com/" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
        <AppInput
            v-model="notificationForm.notification.bearsmsUsername"
            type="text"
            :label="$t('API Username')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.bearsmsHashKey"
            type="password"
            :label="$t('Hash Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.bearsmsSenderId"
            type="text"
            :label="$t('From Name/Number')"
            :help="$t('bearsmsSenderDescription')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.bearsmsPhoneNumber"
            type="text"
            :label="$t('Recipient Number')"
            placeholder="9725XXXXXXXX"
            required
            :help="$t('bearsmsPhoneNumberDescription')"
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
