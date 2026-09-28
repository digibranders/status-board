<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.flashdutyIntegrationKey"
            type="password"
            :label="$t('FlashDuty Push URL')"
            required
            autocomplete="false"
            :placeholder="$t('FlashDuty Push URL Placeholder')"
        />
        <i18n-t tag="div" keypath="wayToGetFlashDutyKey" class="ui-notif__help">
            <a href="https://flashcat.cloud/product/flashduty?from=kuma" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.flashdutySeverity"
            :label="$t('FlashDuty Severity')"
            required
            :options="[
                { value: 'Info', label: 'Info' },
                { value: 'Warning', label: 'Warning' },
                { value: 'Critical', label: 'Critical' },
            ]"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {},
};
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
