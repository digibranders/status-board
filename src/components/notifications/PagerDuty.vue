<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pagerdutyIntegrationKey"
            type="password"
            :label="$t('Integration Key')"
            required
            autocomplete="false"
        />
        <i18n-t tag="div" keypath="wayToGetPagerDutyKey" class="ui-notif__help">
            <a href="https://support.pagerduty.com/docs/services-and-integrations" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pagerdutyIntegrationUrl"
            type="text"
            :label="$t('Integration URL')"
            autocomplete="false"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.pagerdutyPriority"
            :label="$t('Priority')"
            :options="[
                { value: 'info', label: $t('info') },
                { value: 'warning', label: $t('warning') },
                { value: 'error', label: $t('error') },
                { value: 'critical', label: $t('critical') },
            ]"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.pagerdutyAutoResolve"
            :label="$t('Auto resolve or acknowledged')"
            :options="[
                { value: '0', label: $t('do nothing') },
                { value: 'acknowledge', label: $t('auto acknowledged') },
                { value: 'resolve', label: $t('auto resolve') },
            ]"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.pagerdutyIntegrationUrl === "undefined") {
            this.notificationForm.notification.pagerdutyIntegrationUrl = "https://events.pagerduty.com/v2/enqueue";
        }
    },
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
