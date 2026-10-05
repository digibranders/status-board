<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsirApiKey"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsirNumber"
            placeholder="9123456789,09987654321"
            type="text"
            minlength="10"
            :label="$t('Recipient Numbers')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsirTemplate"
            placeholder="12345"
            type="text"
            :label="$t('Template ID')"
            required
        />
        <i18n-t tag="div" class="ui-notif__help" keypath="wayToGetClickSMSIRTemplateID">
            <template #statusboardalert>
                <code>#statusboardalert#</code>
            </template>
            <template #here>
                <a href="https://app.sms.ir/fast-send/template" target="_blank">{{ $t("here") }}</a>
            </template>
        </i18n-t>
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
