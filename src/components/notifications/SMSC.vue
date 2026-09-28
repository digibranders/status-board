<template>
    <div class="ui-notif__field">
        <i18n-t tag="div" class="ui-notif__help" keypath="wayToGetClickSendSMSToken">
            <template #here>
                <a href="https://smsc.kz/" target="_blank">{{ $t("here") }}</a>
            </template>
        </i18n-t>
        <AppInput v-model="notificationForm.notification.smscLogin" type="text" :label="$t('API Username')" required />
        <AppInput
            v-model="notificationForm.notification.smscPassword"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <i18n-t tag="div" keypath="checkPriceAt" class="ui-notif__help">
            <template #service>СМСЦ</template>
            <template #url>
                <a href="https://smsc.kz/tariffs/" target="_blank">https://smsc.kz/tariffs/</a>
            </template>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smscToNumber"
            type="text"
            minlength="11"
            :label="$t('Recipient Number')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smscSenderName"
            type="text"
            minlength="1"
            maxlength="15"
            :label="$t('From Name/Number')"
            :help="$t('Leave blank to use a shared sender number.')"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.smscTranslit"
            :label="$t('smscTranslit')"
            required
            :options="[
                { value: '0', label: $t('Default') },
                { value: '1', label: 'Translit' },
                { value: '2', label: 'MpaHc/Ium' },
            ]"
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
