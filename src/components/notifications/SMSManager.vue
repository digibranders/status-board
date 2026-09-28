<template>
    <div class="ui-notif__field">
        <div class="ui-notif__help">
            {{ $t("SMSManager API Docs") }}
            <a href="https://smsmanager.cz/api/http#send" target="_blank">{{ $t("here") }}</a>
        </div>
        <AppInput v-model="notificationForm.notification.smsmanagerApiKey" type="text" :label="$t('API Key')" />
    </div>
    <div class="ui-notif__field">
        <i18n-t tag="div" keypath="You can divide numbers with commas or semicolons" class="ui-notif__help">
            <template #comma>
                <code>,</code>
            </template>
            <template #semicolon>
                <code>;</code>
            </template>
        </i18n-t>
        <AppInput v-model="notificationForm.notification.numbers" type="text" :label="$t('Recipients')" />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.messageType"
            :label="$t('Gateway Type')"
            :options="[
                { value: 'economy', label: $t('Economy') },
                { value: 'lowcost', label: $t('Lowcost') },
                { value: 'high', label: $t('High') },
            ]"
        />
    </div>
    <div class="ui-notif__field">
        <i18n-t tag="div" keypath="checkPriceAt" class="ui-notif__help">
            <template #service>SMSManager</template>
            <template #url>
                <a href="https://smsmanager.cz/rozesilani-sms/ceny/ceska-republika/" target="_blank">
                    {{ $t("here") }}
                </a>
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
    margin-bottom: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
