<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clicksendsmsLogin"
            type="text"
            :label="$t('API Username')"
            required
        />
        <i18n-t tag="div" class="ui-notif__hint" keypath="wayToGetClickSendSMSToken">
            <a href="http://dashboard.clicksend.com/account/subaccounts" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
        <AppInput
            v-model="notificationForm.notification.clicksendsmsPassword"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="mb-3">
        <i18n-t tag="div" keypath="checkPriceAt" class="ui-notif__hint">
            <template #service>clicksendsms</template>
            <template #url>
                <a href="https://www.clicksend.com/us/pricing" target="_blank">https://clicksend.com/us/pricing</a>
            </template>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clicksendsmsToNumber"
            type="text"
            :label="$t('Recipient Number')"
            required
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clicksendsmsSenderName"
            type="text"
            :label="$t('From Name/Number')"
            :help="$t('Leave blank to use a shared sender number.')"
        />
        <div class="ui-notif__hint">
            <a
                href="https://help.clicksend.com/article/4kgj7krx00-what-is-a-sender-id-or-sender-number"
                target="_blank"
            >
                {{ $t("Read more") }}
            </a>
        </div>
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
