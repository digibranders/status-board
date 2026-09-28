<template>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.promosmsLogin" type="text" :label="$t('promosmsLogin')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.promosmsPassword"
            type="password"
            :label="$t('promosmsPassword')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.promosmsSMSType"
            :label="$t('SMS Type')"
            :options="[
                { value: '0', label: $t('promosmsTypeFlash') },
                { value: '1', label: $t('promosmsTypeEco') },
                { value: '3', label: $t('promosmsTypeFull') },
                { value: '4', label: $t('promosmsTypeSpeed') },
            ]"
        />
        <i18n-t tag="div" keypath="checkPriceAt" class="ui-notif__help">
            <template #service>promosms</template>
            <template #url>
                <a href="https://promosms.com/cennik/" target="_blank">https://promosms.com/cennik/</a>
            </template>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.promosmsPhoneNumber"
            type="text"
            :label="$t('promosmsPhoneNumber')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.promosmsSenderName"
            type="text"
            minlength="3"
            maxlength="11"
            :label="$t('promosmsSMSSender')"
        />
    </div>
    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.promosmsAllowLongSMS">
            {{ $t("promosmsAllowLongSMS") }}
        </AppSwitch>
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
