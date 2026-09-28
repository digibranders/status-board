<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.egosmsUsername"
            type="text"
            :label="$t('API Username')"
            required
        />
        <i18n-t tag="div" class="ui-notif__hint" keypath="wayToGetEgoSMSToken">
            <a href="https://www.egosms.co/" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.egosmsPassword"
            type="password"
            :label="$t('Password')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.egosmsSender"
            type="text"
            :label="$t('From Name/Number')"
            placeholder="EGOSMS"
            :help="$t('egosmsSenderDescription')"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.egosmsPhoneNumber"
            type="text"
            :label="$t('Recipient Number')"
            placeholder="2567XXXXXXXX"
            required
            :help="$t('egosmsPhoneNumberDescription')"
        />
    </div>
</template>
<script>
export default {
    inject: [ "notificationForm" ],};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
